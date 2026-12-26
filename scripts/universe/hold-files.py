"""Keeps the files of some folders in memory until it is told to stop, so that a restart does not wait for the disk.

  python3 -I hold-files.py <files per second> <largest rise in points> <most MB> <folder> [...]

Reads only. Slowly at first, then looks for new files every 20 seconds. Stops reading while the full IO
pressure (avg300) is 10% or more, or has risen by more than allowed; what it already holds stays held.
Run as root: everybody else may lock only little memory. Ends on SIGTERM and lets go of everything.
"""
import ctypes, mmap, os, signal, stat, sys, time
libc = ctypes.CDLL(None, use_errno=True)
libc.mmap.restype = ctypes.c_void_p
libc.mmap.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_long]
libc.mlock.argtypes = libc.munmap.argtypes = [ctypes.c_void_p, ctypes.c_size_t]

def pressure():
    with open('/proc/pressure/io') as f: return float(f.read().split('full')[1].split('avg300=')[1].split()[0])

PAGE = mmap.PAGESIZE
libc.mincore.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p]

def missing(at, size):
    pages = -(-size // PAGE); answer = (ctypes.c_ubyte * pages)()
    if libc.mincore(at, size, answer): raise OSError(ctypes.get_errno(), 'mincore')
    return [i for i in range(pages) if not answer[i] & 1]

def touch(at, pages):
    # mlock says yes for files fresh from the disk although parts of large ones can still be pushed out.
    # A page that was read through this mapping stays.
    for i in pages: ctypes.c_ubyte.from_address(at + i * PAGE).value

def grab(path):
    """((device, inode), address, size), or None for what is gone, empty or no regular file."""
    try: fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except (FileNotFoundError, OSError): return None
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or not info.st_size: return None
        at = libc.mmap(None, info.st_size, mmap.PROT_READ, mmap.MAP_SHARED, fd, 0)
        if at in (None, ctypes.c_void_p(-1).value): raise OSError(ctypes.get_errno(), 'mmap')
        if libc.mlock(at, info.st_size):
            code = ctypes.get_errno(); libc.munmap(at, info.st_size); raise OSError(code, 'mlock: ' + os.strerror(code))
        touch(at, range(-(-info.st_size // PAGE)))
        return (info.st_dev, info.st_ino), at, info.st_size
    finally: os.close(fd)

def main(rate, rise, most, folders):
    held, going, start = {}, [True], pressure()
    for s in (signal.SIGTERM, signal.SIGINT): signal.signal(s, lambda *_: going.__setitem__(0, False))
    def calm(): now = pressure(); return now < 10 and now <= start + rise
    first = True
    while going[0]:
        seen, complete = set(), True
        for folder in folders:
            for base, _, names in os.walk(folder):
                for name in sorted(names):
                    if not going[0]: break
                    path = os.path.join(base, name)
                    try: info = os.lstat(path)
                    except FileNotFoundError: continue
                    key = (info.st_dev, info.st_ino); seen.add(key)
                    if key in held and held[key][1] == info.st_size: continue
                    if len(seen) % 50 == 0 or not first:
                        while going[0] and not calm(): complete = False; time.sleep(5)
                    if sum_held[0] + info.st_size > most * 1e6: sys.exit(f'more than {most} MB, stopped')
                    got = grab(path); time.sleep(1 / rate)
                    if not got: continue
                    if got[0] in held: old = held[got[0]]; libc.munmap(*old); sum_held[0] -= old[1]
                    held[got[0]] = got[1:]; sum_held[0] += got[2]; seen.add(got[0])
        if going[0]:
            # What the backend has replaced or removed is let go again.
            for key in [k for k in held if k not in seen]: at = held.pop(key); libc.munmap(*at); sum_held[0] -= at[1]
            lost = 0
            for at, size in held.values():
                gone = missing(at, size); lost += len(gone); touch(at, gone)
            print(time.strftime('%H:%M:%S', time.gmtime()), f'holding {len(held)} files, {sum_held[0] / 1e6:.1f} MB', f'{lost} pages had gone and were read again' if lost else 'all in memory', '' if complete else '(paused on the way)', flush=True)
            first = False
            for _ in range(20):
                if going[0]: time.sleep(1)
    print('let go', flush=True)

sum_held = [0]
if __name__ == '__main__':
    if len(sys.argv) < 5: sys.exit(__doc__)
    main(float(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]), sys.argv[4:])
