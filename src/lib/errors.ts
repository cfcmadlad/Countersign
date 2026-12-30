/** An error whose message is written for the person using the app. Any other error is logged and shown as "Processing failed". */
export class PublicError extends Error {}

export const messageFor = (error: unknown) =>
  error instanceof PublicError ? error.message : "Processing failed. Try again.";
