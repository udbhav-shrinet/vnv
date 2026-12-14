import sys
import time
import lzma
import json
from pathlib import Path
from datetime import datetime, timezone, timedelta
import instaloader
from instaloader.nodeiterator import NodeIterator

NodeIterator._graphql_page_length = 50

TARGET_DIR = Path('/home/udbhav/vnv/vnv_raw')
TARGET_DIR.mkdir(parents=True, exist_ok=True)
RESUME_FILE = TARGET_DIR / 'resume_iterator.json.xz'

L = instaloader.Instaloader(
    download_pictures=False,
    download_videos=False,
    download_video_thumbnails=False,
    download_geotags=False,
    download_comments=False,
    save_metadata=True,
    compress_json=True,
    dirname_pattern=str(TARGET_DIR)
)

L.context.sleep = lambda *args, **kwargs: None
L.context.do_sleep = lambda *args, **kwargs: None

def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)

def main():
    handle = 'valuenetworkventures'
    log(f"Connecting to Instagram profile @{handle}...")
    profile = instaloader.Profile.from_username(L.context, handle)
    followers = profile.followers or 784
    total_target = 373

    it = profile.get_posts()
    if RESUME_FILE.exists():
        try:
            frozen = instaloader.load_structure_from_file(L.context, str(RESUME_FILE))
            it.thaw(frozen)
            log(f"Thawed iterator at index {it.total_index}")
        except Exception as e:
            log(f"Thaw notice: {e}")

    start_idx = it.total_index
    count = 0
    t0 = time.time()
    posts_data = []

    for post in it:
        node = post._node
        sc = node.get('shortcode') or node.get('code')
        count += 1
        curr = start_idx + count

        date_utc = post.date_utc.strftime('%Y-%m-%d_%H-%M-%S_UTC')
        json_path = TARGET_DIR / f"{date_utc}.json.xz"
        with lzma.open(json_path, 'wt') as fp:
            json.dump({"node": node, "instaloader": {"version": instaloader.__version__}}, fp)

        if count % 25 == 0 or curr >= total_target:
            elapsed = time.time() - t0
            rate = count / max(1, elapsed)
            log(f"[{curr}/{total_target}] Harvested #{curr}: {sc} ({post.date_utc.strftime('%Y-%m-%d')}) | {rate:.1f} posts/s")
            try:
                new_frozen = it.freeze()
                instaloader.save_structure_to_file(new_frozen, str(RESUME_FILE))
            except:
                pass

        if curr >= total_target:
            log(f"[✓] Reached target of {total_target} posts!")
            break

    log(f"[✓] Completed harvesting {count} posts.")

if __name__ == '__main__':
    main()
