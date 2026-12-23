import { helper } from './util.js';
import * as u from './util.js';

export class Service {
  run() {
    this.step();
    return helper(1);
  }
  step() {
    return u.fmt(2);
  }
}

export function main() {
  return new Service().run();
}
