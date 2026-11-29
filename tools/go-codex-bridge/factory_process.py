"""Windows child-tree supervision, using an owned Job Object before resume."""
import ctypes
from ctypes import wintypes
import os
import subprocess
import threading
import time


class WindowsJob:
    def __init__(self):
        if os.name != "nt":
            raise OSError("Windows Job Objects are required for this executor")
        self.api = ctypes.WinDLL("kernel32", use_last_error=True)
        self.api.CreateJobObjectW.restype = wintypes.HANDLE
        self.api.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        self.api.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        self.api.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        self.api.QueryInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p]
        self.api.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
        self.api.CloseHandle.argtypes = [wintypes.HANDLE]
        self.api.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
        self.api.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
        self.api.OpenThread.restype = wintypes.HANDLE
        self.api.OpenThread.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        self.api.ResumeThread.argtypes = [wintypes.HANDLE]
        self.api.ResumeThread.restype = wintypes.DWORD
        self.handle = self.api.CreateJobObjectW(None, None)
        if not self.handle:
            raise ctypes.WinError(ctypes.get_last_error())

        class Limits(ctypes.Structure):
            _fields_ = [("process_time", ctypes.c_int64), ("job_time", ctypes.c_int64),
                        ("flags", wintypes.DWORD), ("minimum", ctypes.c_size_t),
                        ("maximum", ctypes.c_size_t), ("processes", wintypes.DWORD),
                        ("affinity", ctypes.c_size_t), ("priority", wintypes.DWORD),
                        ("scheduling", wintypes.DWORD)]

        class Extended(ctypes.Structure):
            _fields_ = [("limits", Limits), ("io", ctypes.c_uint64 * 6),
                        ("process_memory", ctypes.c_size_t), ("job_memory", ctypes.c_size_t),
                        ("peak_process", ctypes.c_size_t), ("peak_job", ctypes.c_size_t)]

        limits = Extended()
        limits.limits.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not self.api.SetInformationJobObject(self.handle, 9, ctypes.byref(limits), ctypes.sizeof(limits)):
            self.close()
            raise ctypes.WinError(ctypes.get_last_error())

    def assign_and_resume(self, process):
        if not self.api.AssignProcessToJobObject(self.handle, int(process._handle)):
            raise ctypes.WinError(ctypes.get_last_error())

        class ThreadEntry(ctypes.Structure):
            _fields_ = [("size", wintypes.DWORD), ("usage", wintypes.DWORD),
                        ("thread", wintypes.DWORD), ("owner", wintypes.DWORD),
                        ("priority", wintypes.LONG), ("delta", wintypes.LONG), ("flags", wintypes.DWORD)]

        self.api.Thread32First.argtypes = [wintypes.HANDLE, ctypes.POINTER(ThreadEntry)]
        self.api.Thread32Next.argtypes = [wintypes.HANDLE, ctypes.POINTER(ThreadEntry)]
        snapshot = self.api.CreateToolhelp32Snapshot(4, 0)
        if snapshot == ctypes.c_void_p(-1).value:
            raise ctypes.WinError(ctypes.get_last_error())
        resumed = False
        try:
            entry = ThreadEntry()
            entry.size = ctypes.sizeof(entry)
            found = self.api.Thread32First(snapshot, ctypes.byref(entry))
            while found:
                if entry.owner == process.pid:
                    thread = self.api.OpenThread(2, False, entry.thread)
                    if not thread:
                        raise ctypes.WinError(ctypes.get_last_error())
                    try:
                        if self.api.ResumeThread(thread) == 0xFFFFFFFF:
                            raise ctypes.WinError(ctypes.get_last_error())
                        resumed = True
                    finally:
                        self.api.CloseHandle(thread)
                found = self.api.Thread32Next(snapshot, ctypes.byref(entry))
        finally:
            self.api.CloseHandle(snapshot)
        if not resumed:
            raise OSError("The suspended child thread could not be verified")

    def empty(self):
        class Accounting(ctypes.Structure):
            _fields_ = [("times", ctypes.c_int64 * 4), ("faults", wintypes.DWORD),
                        ("total", wintypes.DWORD), ("active", wintypes.DWORD), ("terminated", wintypes.DWORD)]
        data = Accounting()
        if not self.api.QueryInformationJobObject(self.handle, 1, ctypes.byref(data), ctypes.sizeof(data), None):
            raise ctypes.WinError(ctypes.get_last_error())
        return data.active == 0

    def terminate(self):
        if not self.api.TerminateJobObject(self.handle, 1):
            raise ctypes.WinError(ctypes.get_last_error())

    def close(self):
        if self.handle:
            self.api.CloseHandle(self.handle)
            self.handle = None


class TreeProcess:
    def __init__(self, command, *, on_stopped=None, job_factory=WindowsJob,
                 popen=subprocess.Popen, **kwargs):
        self.job = job_factory()
        self.tree_empty = False
        self.on_stopped = on_stopped
        self.finish_lock = threading.RLock()
        self.child = None
        self.supervision_error = None
        try:
            flags = kwargs.pop("creationflags", 0) | 4 | 0x08000000  # suspended + hidden
            self.child = popen(command, creationflags=flags, **kwargs)
            self.job.assign_and_resume(self.child)
        except BaseException:
            if self.child is not None:
                self.child.kill()
                self.child.wait(timeout=5)
            self.job.close()
            raise
        self.pid = self.child.pid
        self.stdin, self.stdout, self.stderr = self.child.stdin, self.child.stdout, self.child.stderr

    def start_monitor(self):
        # Drain descendants when the parent exits, including children that still
        # hold stdout open and would otherwise prevent the caller from reaching wait.
        def monitor():
            try:
                self.wait()
            except Exception as error:
                self.supervision_error = type(error).__name__
        threading.Thread(target=monitor, daemon=True).start()

    def poll(self):
        return self.child.poll()

    def wait(self, timeout=None):
        code = self.child.wait(timeout=timeout)
        with self.finish_lock:
            if not self.tree_empty:
                if not self.job.empty():
                    self.job.terminate()
                self._verify_empty()
        return code

    def stop(self):
        with self.finish_lock:
            if self.tree_empty:
                return
            self.job.terminate()
        self.child.wait(timeout=5)
        with self.finish_lock:
            if not self.tree_empty:
                self._verify_empty()

    def _verify_empty(self):
        deadline = time.monotonic() + 5
        while not self.job.empty():
            if time.monotonic() >= deadline:
                raise OSError("The child process tree remains unverified")
            time.sleep(0.05)
        self.tree_empty = True
        try:
            if self.on_stopped:
                self.on_stopped()
        finally:
            self.job.close()
