#include "model.hpp"
#include <cstdlib>
#define CHECK(x)                                                               \
  if (!(x))                                                                    \
  return __LINE__
int main() {
  Guard g{{200, 200, 200, 200}, 150};
  CHECK(g.stale(350) == -1);
  CHECK(g.stale(371) == 2);
  CHECK(g.stale(390) == 0);
  Chair c;
  for (int i = 0; i < 100; i++)
    c.step(.02, 1, 0, false, i * .02);
  CHECK(c.v == 2);
  auto z = c.z;
  for (int i = 0; i < 30; i++)
    c.step(.02, 1, 1, true, 2 + i * .02);
  CHECK(c.v == 0 && c.w == 0 && c.z > z && c.z - z < .65);
  c.x = 2;
  c.z = 21;
  for (int i = 0; i < 100; i++)
    c.step(.02, 1, 0, false, 4);
  CHECK(c.z < 21.36 && c.blocked);
}
