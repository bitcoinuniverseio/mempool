"""How much of some folders is in memory now, without fincore. Reads no file contents.

  python3 -I files-in-memory.py <folder> [...]

The kernel tells the truth only to the owner of a file or to root: for anybody else
every page counts as present. So this refuses to answer for files it may not ask about.
"""
import ctypes, mmap, os, stat, sys
PAGE = mmap.PAGESIZE
libc = ctypes.CDLL(None, use_errno=True)
libc.mincore.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p]

def held(path):
    """(pages in memory, pages) of a regular file, or None when it has just gone."""
    try: fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NOATIME)
    except FileNotFoundError: return None
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or not info.st_size: return 0, 0
        if os.geteuid() not in (0, info.st_uid): raise PermissionError('not the owner of ' + path)
        pages = -(-info.st_size // PAGE)
        view = mmap.mmap(fd, info.st_size, access=mmap.ACCESS_COPY)
        try:
            anchor = ctypes.c_char.from_buffer(view); answer = (ctypes.c_ubyte * pages)()
            if libc.mincore(ctypes.addressof(anchor), info.st_size, answer): raise OSError(ctypes.get_errno(), 'mincore')
            del anchor
        finally: view.close()
        return sum(b & 1 for b in answer), pages
    finally: os.close(fd)

def main(folders):
    files = inside = total = gone = 0
    for folder in folders:
        for base, _, names in os.walk(folder):
            for name in names:
                path = os.path.join(base, name)
                if os.path.islink(path): continue
                got = held(path)
                if got is None: gone += 1; continue
                files += 1; inside += got[0]; total += got[1]
    print(f'{files} files, {total * PAGE / 1e6:.1f} MB, in memory: {100 * inside / total if total else 100:.1f}%, gone meanwhile: {gone}')

if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit('Usage: files-in-memory.py <folder> [...]')
    main(sys.argv[1:])
