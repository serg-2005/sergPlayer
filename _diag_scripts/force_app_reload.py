import time

import paramiko

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('192.168.1.98', username='root', password='alpine', timeout=15,
          allow_agent=False, look_for_keys=False)

APP = '/media/developer/apps/usr/palm/applications/com.serg4.player'


def sh(cmd, timeout=60):
    _, o, e = c.exec_command(cmd, timeout=timeout)
    out = o.read().decode('utf-8', 'replace')
    err = e.read().decode('utf-8', 'replace')
    return out, err


# 1. Close + hard-kill the app so WAM drops the resident page.
sh('luna-send -n 1 luna://com.webos.applicationManager/close {"id":"com.serg4.player"}')
time.sleep(1)
out, _ = sh('ps | grep com.serg4.player | grep -v grep')
print('before kill:', out.strip()[:200])
sh('pkill -9 -f com.serg4.player || true')
time.sleep(2)
out, _ = sh('ps | grep com.serg4.player | grep -v grep')
print('after kill:', out.strip() or 'GONE')

# 2. Remove stale bundles, keep only the one referenced by index.html.
out, _ = sh(f'cd {APP} && grep -o "assets/[^\\"]*" index.html | head -1')
keep = out.strip().split('/')[-1]
print('keep:', keep)
out, err = sh(
    f'cd {APP}/assets && ls index-*.js | grep -v "^{keep}$" | wc -l && '
    f'ls index-*.js | grep -v "^{keep}$" | xargs rm -f && ls index-*.js'
)
print('assets after cleanup:', out.strip(), err.strip())

# 3. Relaunch cold.
out, err = sh('luna-send -n 1 luna://com.webos.applicationManager/launch {"id":"com.serg4.player","params":{}}')
print('launch:', out.strip() or err.strip())
time.sleep(3)
out, _ = sh('ps | grep com.serg4.player | grep -v grep | head -3')
print('process:', out.strip()[:200])
c.close()
