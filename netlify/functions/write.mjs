import { handle } from "../../lib/core.mjs";

export default (request) => handle("write", request, process.env);
export const config = { path: "/api/write" };
