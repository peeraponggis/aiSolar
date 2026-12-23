export class Shape {
  area(): number { return 0; }
  describe(): string { return String(this.area()); }
}
export class Circle extends Shape {
  area(): number { return 3; }
  info() { return this.describe(); }
}
