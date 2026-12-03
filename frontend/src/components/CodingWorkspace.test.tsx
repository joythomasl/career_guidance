import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../App";
import { getLocalSolvedQuestionIds } from "../placementApi";
import { useAuthStore } from "../store/useAuthStore";

const student = { id: "student-id", username: "Student", role: "STUDENT" } as const;
const question = {
  id: "test-question",
  title: "Sample Question",
  title_slug: "sample-question",
  type: "Programming",
  difficulty: "Easy",
  category: "Algorithms",
  topics: ["Arrays"],
  companies: [],
  starter_code: { python: "# Write your solution" },
};

beforeEach(() => {
  localStorage.clear();
  useAuthStore.getState().logout();
  window.history.replaceState(null, "", `/studio/${question.id}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("requires sign-in to submit and returns to the question with its draft", async () => {
  const requests = vi.fn(async (input: string) => {
    if (input.endsWith("/api/questions")) return Response.json([question]);
    if (input.endsWith("/code/run")) return Response.json({ all_passed: true });
    if (input.endsWith("/code/submit")) return Response.json({ all_passed: true, passed_count: 10, total_count: 10 });
    if (input.endsWith("/session") && useAuthStore.getState().user) return Response.json({ success: true, user: student });
    return Response.json({ success: false }, { status: 401 });
  });
  vi.stubGlobal("fetch", requests);
  vi.spyOn(axios, "post").mockResolvedValue({ data: { success: true, user: student } });

  render(<App />);
  const user = userEvent.setup();
  const editor = await screen.findByRole("textbox", { name: "Code editor" });
  await user.clear(editor);
  await user.type(editor, "print(42)");
  await user.click(screen.getByRole("button", { name: /run sample checks/i }));
  await screen.findByText("All checks passed");
  expect(getLocalSolvedQuestionIds()).toEqual([]);

  await user.click(screen.getByRole("button", { name: /submit hidden tests/i }));
  await screen.findByRole("heading", { name: "Welcome back" });
  expect(requests.mock.calls.some(([url]) => url.endsWith("/code/submit"))).toBe(false);
  expect(getLocalSolvedQuestionIds()).toEqual([]);

  await user.type(screen.getByPlaceholderText("Email address"), "student@example.com");
  await user.type(screen.getByPlaceholderText("Password"), "fixture-password");
  await user.click(screen.getByRole("button", { name: "Log in" }));
  expect(await screen.findByRole("textbox", { name: "Code editor" })).toHaveValue("print(42)");
  await user.click(screen.getByRole("button", { name: /submit hidden tests/i }));
  await screen.findByText("All checks passed");
  expect(getLocalSolvedQuestionIds()).toEqual([question.id]);
});
