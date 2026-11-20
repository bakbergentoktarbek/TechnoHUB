"""Local product image upload and automatic background removal.

Run `python media_server.py`, then open http://127.0.0.1:8001/media.html.
Photo bytes are processed locally using U2-Net's small segmentation model.
"""
from collections import deque
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
import sys
from threading import Lock
from urllib.parse import urlsplit, unquote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / '.tools' / 'media-deps'))
import numpy as np
from PIL import Image, ImageOps, ImageFilter, UnidentifiedImageError
from build import build

MODEL = ROOT / '.tools' / 'models' / 'u2netp.onnx'
MODEL_URL = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx'
MODEL_MD5 = '8e83ca70e441ab06c318d82300c84806'
MAX_UPLOAD = 12 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 24_000_000
_session = None
_lock = Lock()


def catalog():
    source = (ROOT / 'products.js').read_text(encoding='utf-8').split('export const userProfiles')[0]
    return [dict(zip(('id', 'name', 'image'), match)) for match in re.findall(r"id: '([^']+)'[\s\S]*?name: '([^']+)'[\s\S]*?image: '([^']+)'", source)]


def session():
    global _session
    if _session is None:
        import onnxruntime as ort
        if not MODEL.exists():
            MODEL.parent.mkdir(parents=True, exist_ok=True)
            with urlopen(Request(MODEL_URL, headers={'User-Agent':'TechnoHub/1.0'}), timeout=60) as response:
                data = response.read(10 * 1024 * 1024)
            if hashlib.md5(data).hexdigest() != MODEL_MD5:
                raise RuntimeError('Model checksum failed. Retry the download.')
            MODEL.write_bytes(data)
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        _session = ort.InferenceSession(str(MODEL), sess_options=options, providers=['CPUExecutionProvider'])
    return _session


def load_image(data):
    with Image.open(BytesIO(data)) as source:
        if source.format not in ('JPEG', 'PNG', 'WEBP'):
            raise ValueError('JPEG, PNG немесе WebP таңдаңыз.')
        if source.width * source.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError('Сурет тым үлкен. 24 мегапиксельден кіші фото таңдаңыз.')
        image = ImageOps.exif_transpose(source).convert('RGBA')
        image.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
        return image


def largest_object(mask):
    """Discard disconnected props rather than keeping every object in a scene."""
    active = mask > .2
    visited = np.zeros_like(active, dtype=bool)
    largest = []
    for y, x in zip(*np.where(active)):
        if visited[y, x]:
            continue
        visited[y, x] = True
        component, queue = [], deque([(int(y), int(x))])
        while queue:
            cy, cx = queue.popleft()
            component.append((cy, cx))
            for ny, nx in ((cy-1,cx), (cy+1,cx), (cy,cx-1), (cy,cx+1)):
                if 0 <= ny < active.shape[0] and 0 <= nx < active.shape[1] and active[ny,nx] and not visited[ny,nx]:
                    visited[ny,nx] = True
                    queue.append((ny,nx))
        if len(component) > len(largest):
            largest = component
    # Only remove small disconnected clutter; paired earbuds can both be useful.
    if largest:
        keep = np.zeros_like(mask)
        ys, xs = zip(*largest)
        keep[ys, xs] = mask[ys, xs]
        if len(largest) > int(active.sum() * .75):
            return keep
    return mask


def normalize_asset(image):
    bbox = image.getchannel('A').point(lambda a: 255 if a > 30 else 0).getbbox()
    if not bbox:
        raise ValueError('Тауар анықталмады. Басқа фото таңдаңыз.')
    image = image.crop(bbox)
    scale = 860 / max(image.size)
    image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    canvas.alpha_composite(image, ((1024-image.width)//2, (1024-image.height)//2))
    output = BytesIO()
    canvas.save(output, format='PNG', optimize=True)
    return output.getvalue()


def clear_solid_color_background(image, alpha):
    """Refine a strongly colored studio backdrop, including holes in headphones."""
    pixels = np.asarray(image.convert('RGB'), dtype=np.float32)
    border = np.concatenate((pixels[0], pixels[-1], pixels[:,0], pixels[:,-1]))
    backdrop = np.median(border, axis=0)
    saturation = (backdrop.max() - backdrop.min()) / max(float(backdrop.max()), 1)
    uniform = (np.linalg.norm(border - backdrop, axis=1) < 50).mean()
    # Neutral silver/white products must not be removed by color similarity.
    if saturation > .55 and backdrop.max() > 180 and uniform > .65:
        distance = np.linalg.norm(pixels - backdrop, axis=2)
        opacity = np.clip((distance - 70) / 35, 0, 1)
        hsv = np.asarray(image.convert('RGB').convert('HSV'), dtype=np.float32)
        background_hue = np.asarray(Image.new('RGB', (1,1), tuple(int(v) for v in backdrop)).convert('HSV'))[0,0,0]
        hue_difference = np.abs(hsv[:,:,0] - float(background_hue))
        hue_difference = np.minimum(hue_difference, 255-hue_difference)
        backdrop_pixels = (hue_difference < 12) & (hsv[:,:,1] > 80) & (hsv[:,:,2] > 170)
        opacity[backdrop_pixels] = 0
        alpha = Image.fromarray(np.uint8(np.asarray(alpha, dtype=np.float32) * opacity))
    return alpha


def remove_background(data):
    image = load_image(data)
    # Preserve an already transparent cutout instead of segmenting it again.
    if image.getchannel('A').getextrema()[0] < 255:
        return normalize_asset(image)
    with _lock:
        engine = session()
        pixels = np.asarray(image.convert('RGB').resize((320,320), Image.Resampling.LANCZOS), dtype=np.float32)
        pixels /= max(float(pixels.max()), 1e-6)
        pixels = (pixels - np.array([.485,.456,.406], dtype=np.float32)) / np.array([.229,.224,.225], dtype=np.float32)
        prediction = engine.run(None, {engine.get_inputs()[0].name: pixels.transpose(2,0,1)[None]})[0][0,0]
        span = float(prediction.max() - prediction.min())
        if span < 1e-6:
            raise ValueError('Тауар анықталмады. Басқа фото таңдаңыз.')
        prediction = largest_object((prediction - prediction.min()) / span)
        alpha = Image.fromarray(np.uint8(np.clip(prediction, 0, 1) * 255)).resize(image.size, Image.Resampling.LANCZOS)
        alpha = clear_solid_color_background(image, alpha)
        image.putalpha(alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.5)))
    return normalize_asset(image)


def save_product_image(product_id, data):
    if product_id not in {p['id'] for p in catalog()}:
        raise ValueError('Белгісіз тауар.')
    image = load_image(data)
    if image.getchannel('A').getextrema()[0] == 255:
        raise ValueError('Алдымен фонды алып тастаңыз.')
    data = normalize_asset(image)
    filename = f'{product_id}-{hashlib.sha256(data).hexdigest()[:12]}.png'
    folder = ROOT / 'assets' / 'products'
    folder.mkdir(parents=True, exist_ok=True)
    with _lock:
        (folder / filename).write_bytes(data)
        manifest = ROOT / 'assets' / 'product-images.json'
        mapping = json.loads(manifest.read_text(encoding='utf-8')) if manifest.exists() else {}
        mapping[product_id] = f'assets/products/{filename}'
        manifest.write_text(json.dumps(mapping, ensure_ascii=False, indent=2), encoding='utf-8')
        build()
    return mapping[product_id]


class MediaHandler(SimpleHTTPRequestHandler):
    def send_data(self, data, content_type='application/json; charset=utf-8', status=200):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def end_headers(self):
        path = urlsplit(self.path).path
        if path.endswith(('.html', '.css', '.js')) or path == '/':
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def do_GET(self):
        if urlsplit(self.path).path == '/api/products':
            return self.send_data(json.dumps(catalog(), ensure_ascii=False).encode())
        # This local tool serves only its public shop assets, not model caches.
        if any(part.startswith('.') or part in ('tests', '__pycache__') for part in unquote(urlsplit(self.path).path).split('/') if part):
            return self.send_error(404)
        super().do_GET()

    def do_POST(self):
        origin = self.headers.get('Origin')
        if origin and origin != f'http://{self.headers.get("Host")}':
            return self.send_data(b'{"error":"Origin rejected"}', status=403)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= MAX_UPLOAD:
                raise ValueError('12 MB дейінгі фото таңдаңыз.')
            data = self.rfile.read(length)
            path = urlsplit(self.path).path
            if path == '/api/remove-background':
                return self.send_data(remove_background(data), 'image/png')
            match = re.fullmatch(r'/api/products/([a-z0-9-]+)/image', path)
            if match:
                image_path = save_product_image(match[1], data)
                return self.send_data(json.dumps({'image':image_path}).encode())
            return self.send_error(404)
        except (ValueError, UnidentifiedImageError, Image.DecompressionBombError) as error:
            self.send_data(json.dumps({'error':str(error)}, ensure_ascii=False).encode(), status=400)
        except Exception as error:
            print(f'Image processing failed: {error}', file=sys.stderr)
            self.send_data(json.dumps({'error':'Фонды алып тастау орындалмады. Қайталап көріңіз.'}, ensure_ascii=False).encode(), status=503)


if __name__ == '__main__':
    handler = partial(MediaHandler, directory=str(ROOT))
    print('TechnoHub: http://127.0.0.1:8001 — photo manager: /media.html', flush=True)
    ThreadingHTTPServer(('127.0.0.1', 8001), handler).serve_forever()
