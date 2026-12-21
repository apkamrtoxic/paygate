cd /home/claude/pgv
redis-server --port 6380 --save "" --daemonize yes >/dev/null; sleep 0.5; redis-cli -p 6380 flushall >/dev/null
(node dev/redis-rest-bridge.js >/tmp/bridge.log 2>&1 &) ; sleep 1
export UPSTASH_REDIS_REST_URL=http://127.0.0.1:8079 UPSTASH_REDIS_REST_TOKEN=test SESSION_SECRET=s3cret ADMIN_PASSWORD=adminpw WEBHOOK_SECRET=wh PORT=3000
(node dev/server.js >/tmp/dev.log 2>&1 &) ; sleep 1
"$@"
pkill -f "dev/server.js"; pkill -f redis-rest-bridge; redis-cli -p 6380 shutdown nosave 2>/dev/null
