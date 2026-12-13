// Thrown by a wave 1 stub until its stream fills it in. The refresh route answers it with a plain 400.
export class NotBuilt extends Error {
  constructor(what: string) {
    super(`The ${what} isn't built yet.`);
    this.name = "NotBuilt";
  }
}
