import { describe, expect, it } from "vite-plus/test";

import { pageTitle } from "@/lib/page-title";

import {
  NOTE_CREATE_DIALOG_TITLE,
  NOTE_EDIT_DIALOG_TITLE,
  NOTES_PAGE_TITLE,
} from "./notes-page-constants";
import { noteDialogKey, notesDocumentTitle, notesPageStatus, toNoteView } from "./notes-page-data";
import { NOTE } from "./schema.test-helpers";

describe("toNoteView", () => {
  it("所有者の id を渡さず、日時は Date のまま渡す", () => {
    expect(toNoteView(NOTE)).toEqual({
      id: NOTE.id,
      title: NOTE.title,
      body: NOTE.body,
      dueDate: NOTE.dueDate,
      createdAt: NOTE.createdAt,
      updatedAt: NOTE.updatedAt,
    });
  });
});

describe("ダイアログの key と title", () => {
  it("編集の key は id ごとに変わる (開いたまま別の id へ移るとフォームを作り直す)", () => {
    const a = noteDialogKey({ kind: "edit", note: toNoteView(NOTE) });
    const b = noteDialogKey({ kind: "edit", note: toNoteView({ ...NOTE, id: NOTE.id + 1 }) });
    expect(a).not.toBe(b);
  });

  it("閉じていれば一覧の title、編集なら編集の title", () => {
    expect(notesDocumentTitle({ notes: [], dialog: { kind: "closed" } })).toBe(
      pageTitle(NOTES_PAGE_TITLE),
    );
    expect(
      notesDocumentTitle({ notes: [], dialog: { kind: "edit", note: toNoteView(NOTE) } }),
    ).toBe(pageTitle(NOTE_EDIT_DIALOG_TITLE));
  });

  it("一覧を読めなかったら、閉じているときの title の前に「エラー: 」を付け、開いたダイアログの title には付けない", () => {
    expect(notesDocumentTitle({ notes: null, dialog: { kind: "closed" } })).toBe(
      `エラー: ${pageTitle(NOTES_PAGE_TITLE)}`,
    );
    expect(notesDocumentTitle({ notes: null, dialog: { kind: "create" } })).toBe(
      pageTitle(NOTE_CREATE_DIALOG_TITLE),
    );
  });
});

describe("notesPageStatus", () => {
  const note = toNoteView(NOTE);

  it.each([
    ["閉じている", { kind: "closed" }, 200],
    ["新規", { kind: "create" }, 200],
    ["編集", { kind: "edit", note }, 200],
    ["開く 1 件が無い", { kind: "edit-not-found", id: 1 }, 404],
    ["開く 1 件を読めない", { kind: "edit-failed", id: 1 }, 500],
  ] as const)("一覧を読めたとき、ダイアログが%sなら %i", (_label, dialog, status) => {
    expect(notesPageStatus({ notes: [note], dialog })).toBe(status);
  });

  it("一覧を読めなければ、開く 1 件が無くても 500", () => {
    expect(notesPageStatus({ notes: null, dialog: { kind: "edit-not-found", id: 1 } })).toBe(500);
  });
});
