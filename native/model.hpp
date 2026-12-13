#pragma once
#include <algorithm>
#include <cmath>
struct Chair {
  double x = 0, z = 0, a = 0, v = 0, w = 0, travel = 0;
  bool blocked = false;
  void step(double dt, int drive, int turn, bool stop, double time) {
    auto approach = [dt](double now, double goal, double rate) {
      return now + std::clamp(goal - now, -rate * dt, rate * dt);
    };
    v = approach(v, stop ? 0 : drive * (drive < 0 ? .85 : 2.),
                 stop    ? 3.4
                 : drive ? 1.5
                         : 2.4);
    w = approach(w, stop ? 0 : turn * 1.55, stop ? 7 : 4);
    a += w * dt;
    double X = x + sin(a) * v * dt, Z = z + cos(a) * v * dt;
    blocked = fabs(X) > 3.42 || Z < -1 || Z > 32 ||
              (Z > 22 && fabs(X) > 1.53) ||
              (X > 2.65 && (fabs(Z - 3.23) < .8 || fabs(Z - 12.13) < .8)) ||
              (fabs(Z - 22) < .65 && fabs(X) > 1.21);
    for (double d : {5., 14., 19.})
      blocked |= X > 2.38 && fabs(Z - d) < 1.69;
    for (double d : {3., 11., 18.})
      blocked |= X < -2.65 && fabs(Z - d) < .86;
    blocked |= hypot(X - 1.38, Z - 12) < 1.02;
    blocked |= hypot(X + 1.55, Z - 7 - .95 * sin(time)) < .77 ||
               hypot(X - 1.7, Z - 16 - 1.5 * sin(time * .7)) < .77;
    blocked |= hypot(X - .65, Z - 30) < .85;
    if (blocked)
      v = 0;
    else {
      x = X;
      z = Z;
      travel += v * dt;
    }
  }
};
struct Guard {
  long long beat[4] = {}, sample = 0;
  int stale(long long t) const {
    for (int i = 0; i < 4; i++)
      if (t - beat[i] > 180)
        return i;
    return t - sample > 220 ? 2 : -1;
  }
};
