/** An error whose message is written for the user (shown as is). Never put secrets in it. */
export class UserError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "UserError";
  }
}
