import { handle } from "../../lib/core.mjs";

export default (request) => handle("speak", request, process.env);
export const config = { path: "/api/speak" };
