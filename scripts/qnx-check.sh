#!/bin/sh
# Run from the repository root after sourcing the SDP environment.
set -eu
: "${QNX_HOST:?Source qnxsdp-env.sh from QNX SDP 8.0}"
: "${QNX_TARGET:?Source qnxsdp-env.sh from QNX SDP 8.0}"
command -v q++ >/dev/null
cmake -S . -B build-qnx -DCMAKE_TOOLCHAIN_FILE="$PWD/native/qnx.cmake" -DCMAKE_BUILD_TYPE=Release
cmake --build build-qnx --verbose
file build-qnx/lifeline
if [ -z "${QNX_GUEST:-}" ]; then
 echo 'Cross-build complete. Set QNX_GUEST to an SSH alias to test on QNX 8.0.'
 exit 0
fi
ssh -T -o BatchMode=yes "$QNX_GUEST" 'uname -a; uname -s | grep QNX && uname -r | grep "^8\.0"'
for app in unit lifeline; do
 ssh -T -o BatchMode=yes "$QNX_GUEST" "cat > /tmp/$app && chmod 700 /tmp/$app" < "build-qnx/$app"
done
ssh -T -o BatchMode=yes "$QNX_GUEST" /tmp/unit
node tests/process.mjs
