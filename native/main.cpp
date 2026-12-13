#include "model.hpp"
#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <fcntl.h>
#include <signal.h>
#include <string>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#ifdef __QNXNTO__
#include <sched.h>
#include <sys/neutrino.h>
constexpr auto backend = "QNX";
int channel;
void priority(int p) {
  sched_param param{};
  param.sched_priority = p;
  if (sched_setscheduler(0, SCHED_RR, &param) < 0) {
    perror("sched_setscheduler");
    exit(1);
  }
}
#else
#include <poll.h>
#include <sys/socket.h>
constexpr auto backend = "Portable";
#endif
using Ms = long long;
Ms now() {
  timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000LL + t.tv_nsec / 1000000;
}
struct Command {
  int drive = 0, turn = 0, fault = 0;
  double x = 0, z = 0, speed = 0;
};
struct Beat {
  int id, pid, seq, drive, turn, forward, reverse;
  Ms sent;
  double reading;
};
struct Worker {
  int pid = 0, fd = -1, seq = 0;
};
Worker workers[4];
int target[] = {-1, 0, 1, 2, 3, 0, 0};
void child(int id, int fd) {
#ifdef __QNXNTO__
  priority(10);
  fd = ConnectAttach(0, getppid(), channel, _NTO_SIDE_CHANNEL, 0);
  if (fd < 0)
    _exit(2);
#endif
  Command c;
  int seq = 0;
  double reading = 0;
  while (getppid() != 1) {
    int f = target[c.fault] == id ? c.fault : 0;
    if (f == 1 || f == 4)
      _exit(90 + f);
    if (f == 2) {
      sleep(3);
      continue;
    }
    if (f == 5) {
      Ms end = now() + 350;
      while (now() < end) {
      }
    }
    if (f != 3) {
      seq++;
      if (id == 2)
        reading = hypot(.65 - c.x, 30 - c.z);
      if (id == 3)
        reading = round(fabs(c.speed) * 10) / 10;
    }
    Beat b{id,
           getpid(),
           seq,
           c.drive,
           c.turn,
           f == 6 || c.drive > 0,
           f == 6 || c.drive < 0,
           now(),
           reading};
#ifdef __QNXNTO__
    if (MsgSend(fd, &b, sizeof b, &c, sizeof c) < 0)
      break;
#else
    pollfd channel{fd, POLLIN, 0};
    if (send(fd, &b, sizeof b, 0) < 0 || poll(&channel, 1, 2000) <= 0 ||
        recv(fd, &c, sizeof c, 0) != sizeof c)
      break;
#endif
    usleep(35000);
  }
  _exit(0);
}
void start(int id) {
  auto &w = workers[id];
  if (w.pid > 0) {
    if (waitpid(w.pid, nullptr, WNOHANG) == 0) {
      kill(w.pid, SIGKILL);
      waitpid(w.pid, nullptr, 0);
    }
    if (w.fd >= 0)
      close(w.fd);
  }
  int pair[2] = {-1, -1};
#ifndef __QNXNTO__
  if (socketpair(AF_UNIX, SOCK_DGRAM, 0, pair))
    exit(2);
#endif
  int p = fork();
  if (p < 0)
    exit(2);
  if (!p) {
    for (auto &s : workers)
      if (s.fd >= 0)
        close(s.fd);
    if (pair[0] >= 0)
      close(pair[0]);
    child(id, pair[1]);
  }
  if (pair[1] >= 0)
    close(pair[1]);
  w = {p, pair[0], 0};
}
int main() {
#ifdef __QNXNTO__
  priority(15);
  channel = ChannelCreate(_NTO_CHF_FIXED_PRIORITY);
  int co = ConnectAttach(0, 0, channel, _NTO_SIDE_CHANNEL, 0);
  sigevent event{};
  SIGEV_PULSE_INIT(&event, co, 15, _PULSE_CODE_MINAVAIL, 0);
  timer_t timer;
  itimerspec interval{{0, 20000000}, {0, 20000000}};
  if (channel < 0 || co < 0 || timer_create(CLOCK_MONOTONIC, &event, &timer) ||
      timer_settime(timer, 0, &interval, nullptr))
    return 2;
#endif
  Ms origin = now();
  for (int i = 0; i < 4; i++)
    start(i);
  if (fcntl(0, F_SETFL, O_NONBLOCK) < 0) {
    perror("nonblocking input");
    return 2;
  }
  Chair safe, base;
  Guard guard;
  Command input, joy, nav, held;
  Ms last = 0, issued = -1000, injected = -1, detected = -1, restarted = -1,
     ready = -1, stopped = -1;
  int fault = 0, bad = -1;
  bool conflict = false;
  double range = 0, display = 0;
  std::string pending;
  while (true) {
    auto reply = [&](Beat b) {
      Ms stamp = b.sent - origin;
      int i = b.id;
      if (i < 0 || i > 3 || workers[i].pid != b.pid)
        return Command{};
      guard.beat[i] = stamp;
      if (i == 2 && workers[i].seq != b.seq)
        guard.sample = stamp;
      workers[i].seq = b.seq;
      if (i == 2)
        range = b.reading;
      if (i == 3)
        display = b.reading;
      if (i == 1)
        joy = {b.drive, b.turn};
      if (i == 0) {
        nav = {b.drive, b.turn};
        conflict = b.forward && b.reverse;
      }
      Command out = i == 0 ? joy : input;
      out.x = safe.x;
      out.z = safe.z;
      out.speed = safe.v;
      out.fault = restarted < 0 ? fault : 0;
      return out;
    };
#ifdef __QNXNTO__
    while (true) {
      union {
        Beat b;
        struct _pulse pulse;
      } msg;
      int rc = MsgReceive(channel, &msg, sizeof msg, nullptr);
      if (rc < 0) {
        if (errno == EINTR)
          continue;
        perror("MsgReceive");
        return 2;
      }
      if (rc == 0)
        break;
      if (rc > 0) {
        auto c = reply(msg.b);
        MsgReply(rc, 0, &c, sizeof c);
      }
    }
#else
    usleep(20000);
    for (auto &w : workers) {
      Beat b;
      if (recv(w.fd, &b, sizeof b, MSG_DONTWAIT) == sizeof b) {
        auto c = reply(b);
        send(w.fd, &c, sizeof c, 0);
      }
    }
#endif
    Ms t = now() - origin;
    double dt = std::min(.08, (t - last) / 1000.);
    last = t;
    char buf[256];
    int n = read(0, buf, sizeof buf);
    if (!n ||
        (n < 0 && errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR))
      break;
    if (n > 0)
      pending.append(buf, n);
    while (pending.find('\n') != std::string::npos) {
      auto pos = pending.find('\n');
      auto line = pending.substr(0, pos);
      pending.erase(0, pos + 1);
      int d, r, f;
      if (sscanf(line.c_str(), "move %d %d", &d, &r) == 2 && d >= -1 &&
          d <= 1 && r >= -1 && r <= 1) {
        input = {d, r};
        issued = t;
      }
      if (sscanf(line.c_str(), "fail %d", &f) == 1 && f >= 1 && f <= 6 &&
          !fault && detected < 0) {
        fault = f;
        injected = t;
        held = nav;
        base = safe;
      }
      if (line == "resume" && ready >= 0 && guard.stale(t) < 0 && !conflict &&
          !input.drive && !input.turn && !nav.drive && !nav.turn) {
        fault = 0;
        bad = -1;
        injected = detected = restarted = ready = stopped = -1;
        base = safe;
        issued = -1000;
      }
      if (line == "reset" && !fault && detected < 0) {
        safe = base = Chair{};
        issued = -1000;
      }
    }
    bool expired = t - issued > 300;
    if (expired)
      input = {};
    int stale = guard.stale(t);
    if (detected < 0 && (stale >= 0 || conflict)) {
      detected = t;
      bad = conflict ? 0 : stale;
      if (injected < 0) {
        injected = t;
        held = nav;
        base = safe;
      }
    }
    bool stop = detected >= 0;
    safe.step(dt, nav.drive, nav.turn, stop || expired, t * .001);
    if (injected >= 0)
      base.step(dt, held.drive, held.turn, false, t * .001);
    else
      base = safe;
    if (stop) {
      if (stopped < 0 && !safe.v && !safe.w)
        stopped = t;
      if (restarted < 0 && t - detected >= 900) {
        start(bad);
        restarted = t;
        guard.beat[bad] = -1000;
        conflict = false;
      }
      if (restarted >= 0 && t - restarted >= 250 && guard.stale(t) < 0 &&
          !conflict && stopped >= 0)
        ready = ready < 0 ? t : ready;
      if (guard.stale(t) >= 0 || conflict)
        ready = -1;
    }
    auto chair = [](Chair c) {
      printf("{\"x\":%.4f,\"z\":%.4f,\"a\":%.4f,\"v\":%.4f,\"travel\":%.4f,"
             "\"blocked\":%d}",
             c.x, c.z, c.a, c.v, c.travel, c.blocked);
    };
    printf(
        "{\"backend\":\"%s\",\"t\":%lld,\"fault\":%d,\"bad\":%d,\"injected\":%"
        "lld,\"detected\":%lld,\"stopped\":%lld,\"restarted\":%lld,\"ready\":%"
        "lld,\"expired\":%d,\"sample\":%lld,\"command\":[%d,%d],\"safe\":",
        backend, t, fault, bad, injected, detected, stopped, restarted, ready,
        expired, guard.sample, nav.drive, nav.turn);
    chair(safe);
    printf(",\"range\":%.3f,\"display\":%.1f,\"base\":", range, display);
    chair(base);
    printf(",\"workers\":[");
    for (int i = 0; i < 4; i++)
      printf("%s[%d,%d,%lld]", i ? "," : "", workers[i].pid, workers[i].seq,
             guard.beat[i]);
    puts("]}");
    fflush(stdout);
  }
  for (auto w : workers) {
    kill(w.pid, SIGKILL);
    waitpid(w.pid, nullptr, 0);
  }
}
