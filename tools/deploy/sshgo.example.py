"""Local launcher. Copy to sshgo.py (gitignored) and fill SSH_PASS from your password manager.

    python tools/deploy/sshgo.py tools/deploy/push.py
"""
import os
import subprocess
import sys

os.environ.update({
    "SSH_HOST": "your-server-host",
    "SSH_PORT": "22",
    "SSH_USER": "your-ssh-user",
    "SSH_PASS": os.environ["SSH_PASS"],
})
target = sys.argv[1]
sys.exit(subprocess.run([sys.executable, target]).returncode)
