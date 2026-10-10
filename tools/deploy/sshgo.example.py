"""Local launcher. Copy to sshgo.py (gitignored) and fill SSH_PASS from your password manager.

    python tools/deploy/sshgo.py tools/deploy/push.py
"""
import os
import subprocess
import sys

os.environ.update({
    "SSH_HOST": "159.65.189.175",
    "SSH_PORT": "22",
    "SSH_USER": "master_kjmukkqwmx",
    "SSH_PASS": os.environ["SSH_PASS"],
})
target = sys.argv[1]
sys.exit(subprocess.run([sys.executable, target]).returncode)
