import type { Ambiente } from "../../src/ambiente.ts";

declare global {
  namespace Cloudflare {
    interface Env extends Ambiente {}
  }
}
