import paramiko

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('192.168.1.98', username='root', password='alpine', timeout=15,
          allow_agent=False, look_for_keys=False)

cmd = (
    'cd /media/developer/apps/usr/palm/applications/com.serg4.player && '
    'echo INDEX_REFS: && grep -o "assets/[^\\"]*" index.html | head -3 && '
    'echo ASSETS: && ls assets/ && '
    'echo INDEX_MD5: && md5sum index.html'
)
_, o, e = c.exec_command(cmd)
print(o.read().decode())
err = e.read().decode()
if err:
    print('[stderr]', err)
c.close()
