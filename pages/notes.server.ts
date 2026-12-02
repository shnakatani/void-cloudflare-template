import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { requireAuth } from "void/auth";
import { db } from "void/db";

import { notesDocumentTitle, notesPageStatus } from "@/features/notes/notes-page-data";
import { loadNotesPage } from "@/features/notes/notes-page-data.server";
import { notesListUrl } from "@/features/notes/notes-url";
import { createNote, removeNote, updateNote } from "@/features/notes/queries.server";
import {
  noteIdSchema,
  noteInputSchema,
  noteListFilterSchema,
  noteUpdateSchema,
} from "@/features/notes/schema";

// /notes への未ログインの要求は middleware が止める (src/features/auth/access.ts)。requireAuth は user を読み、middleware を抜けた要求も 401 で止める
// 読めなかったものと無い 1 件は、ページを描いたまま HTTP の status で伝える (notesPageStatus)。
// action の応答のページを描くときも Void はこの loader を走らせ、client は非 2xx の action の応答を失敗として扱うので、ページを開く要求 (GET と HEAD) にだけ付ける
export const loader = defineHandler(async (c) => {
  const page = await loadNotesPage(db, requireAuth(c).id, c.req.query());
  if (c.req.method === "GET" || c.req.method === "HEAD") {
    c.status(notesPageStatus(page));
  }
  return page;
});

export type Props = InferProps<typeof loader>;

export const head = defineHead<Props>((_c, props) => ({ title: notesDocumentTitle(props) }));

/**
 * 保存と削除のあと戻る一覧の URL。今のページへの送信には Void がページの query を足す
 * (Void docs「Actions & Forms」の Query parameters after submission) ので、q は `c.req.query()` で読める
 */
function listUrlOf(q: string | undefined) {
  return notesListUrl(v.parse(noteListFilterSchema, { q }).q);
}

// 保存と削除のあとは q を保った一覧へ redirect し、ダイアログを閉じることと一覧の更新を 1 往復で済ませる
export const actions = {
  create: defineHandler.withValidator({ body: noteInputSchema })(async (c, { body }) => {
    await createNote(db, requireAuth(c).id, body);
    return c.redirect(listUrlOf(c.req.query("q")));
  }),
  update: defineHandler.withValidator({ body: noteUpdateSchema })(async (c, { body }) => {
    await updateNote(db, requireAuth(c).id, body);
    return c.redirect(listUrlOf(c.req.query("q")));
  }),
  delete: defineHandler.withValidator({ body: noteIdSchema })(async (c, { body }) => {
    await removeNote(db, requireAuth(c).id, body.id);
    return c.redirect(listUrlOf(c.req.query("q")));
  }),
};
