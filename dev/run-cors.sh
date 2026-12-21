cd /home/claude/ui_test && (python3 -m http.server 4000 >/dev/null 2>&1 &) ; (python3 -m http.server 4001 >/dev/null 2>&1 &)
export ALLOWED_ORIGIN=http://127.0.0.1:4000
cd /home/claude/pgv && bash dev/run-test.sh python3 dev/cors.py
pkill -f "http.server 400" 2>/dev/null
