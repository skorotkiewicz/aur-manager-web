import { render, route } from "rwsdk/router";
import { defineApp } from "rwsdk/worker";

import { Document } from "@/app/document";
import { setCommonHeaders } from "@/app/headers";
import { Home } from "@/app/pages/home";
import { listComments, listPackages } from "@/app/aur/api";

export type AppContext = {};

export default defineApp([
  setCommonHeaders(),
  route("/api/packages", { get: listPackages }),
  route("/api/comments", { get: listComments }),
  render(Document, [route("/", Home)]),
]);
