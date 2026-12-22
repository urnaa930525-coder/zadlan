import { handle } from "../../lib/core.mjs";

export default (request) => handle("transcribe", request, process.env);
export const config = { path: "/api/transcribe" };
