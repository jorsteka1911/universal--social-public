"""JORDAYKAT experimental image-to-video worker. Run on a GPU host, not Vercel.
Requires torch, diffusers with WanImageToVideoPipeline, transformers, accelerate,
Pillow, imageio and imageio-ffmpeg. Supply a locally installed compatible
Wan image-to-video Diffusers checkpoint whose license you have verified.
No automatic model downloads or external API calls.
"""
import argparse
from pathlib import Path
import tempfile
import os
import json

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", required=True, type=Path)
    p.add_argument("--image", required=True, type=Path)
    p.add_argument("--prompt", required=True)
    p.add_argument("--output", required=True, type=Path)
    p.add_argument("--seed", type=int, default=42)
    a = p.parse_args()
    if not a.model.is_dir() or not a.image.is_file():
        p.error("Local model directory and reference image are required")
    if not a.prompt.strip() or a.output.suffix.lower() != ".mp4":
        p.error("A prompt and MP4 output are required")
    if a.output.exists():
        p.error("Output already exists")
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    config = a.model / "model_index.json"
    if not config.is_file():
        p.error("Missing Diffusers model_index.json")
    with config.open(encoding="utf-8") as f:
        model_class = json.load(f).get("_class_name")
    if model_class not in ("WanImageToVideoPipeline",):
        p.error(f"Unsupported checkpoint pipeline: {model_class!r}; do not load incompatible weights")
    import torch
    from PIL import Image, ImageOps
    from diffusers import WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    import imageio.v3 as iio
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU required; no slideshow fallback")
    with Image.open(a.image) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
        width, height = (480, 832) if image.height > image.width else (832, 480)
        image = ImageOps.fit(image, (width, height))
    if not torch.cuda.is_bf16_supported():
        raise RuntimeError("GPU does not support required bfloat16 precision")
    pipe = WanImageToVideoPipeline.from_pretrained(
        str(a.model), torch_dtype=torch.bfloat16, local_files_only=True)
    print(json.dumps({"status":"model_loaded","pipeline":model_class}), flush=True)
    pipe.enable_model_cpu_offload()
    print(json.dumps({"status":"generating","frames":49}), flush=True)
    result = pipe(image=image, prompt=a.prompt, height=height, width=width,
                  num_frames=49, num_inference_steps=30,
                  negative_prompt="distorted anatomy, extra limbs, flicker, jitter, blurry face, warped hands, abrupt motion",
                  generator=torch.Generator(device="cpu").manual_seed(a.seed))
    frames = result.frames[0]
    if len(frames) != 49:
        raise RuntimeError("Unexpected frame count")
    a.output.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(suffix=".mp4", dir=a.output.parent)
    os.close(fd)
    try:
        export_to_video(frames, name, fps=16)
        count = 0
        for decoded in iio.imiter(name, plugin="FFMPEG"):
            if decoded.shape[:2] != (height, width):
                raise RuntimeError("Decoded video dimensions differ from requested dimensions")
            count += 1
        if count != len(frames):
            raise RuntimeError("Decoded frame count differs from generated frame count")
        os.link(name, a.output)
        print(json.dumps({"status":"verified","frames":count,"fps":16,"width":width,"height":height,"output":str(a.output)}, ensure_ascii=False))
    finally:
        if os.path.exists(name):
            os.unlink(name)

if __name__ == "__main__":
    main()
