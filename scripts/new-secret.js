// Prints a new random SECRET_KEY. Put it in .env yourself.
import { randomBytes } from "node:crypto";
console.log(randomBytes(32).toString("base64url"));
