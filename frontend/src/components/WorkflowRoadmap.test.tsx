import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../App";
import { useAuthStore } from "../store/useAuthStore";

const student = { id: "student-id", username: "Student", role: "STUDENT" } as const;
const storageKey = "jobway-checks:role:backend_swe";
const firstCheck = "role:backend_swe:1:0";
const toggleLabel = "Mark Understand Big-O time and space trade-offs complete";

vi.mock("../placementApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../placementApi")>();
  return {
    ...actual,
    getActiveWorkflow: async () => ({
      mode: "role",
      target_id: "backend_swe",
      title: "Backend roadmap",
      overall_progress: 0,
      phases: [{
        number: 1,
        title: "Foundations",
        description: "Learn the basics.",
        questions_by_difficulty: { Easy: [], Medium: [], Hard: [] },
        opted_out_questions: [],
        total: 0,
        solved: 0,
        opted_out: 0,
        progress_percentage: 0,
      }],
    }),
  };
});

beforeEach(() => {
  localStorage.clear();
  useAuthStore.getState().logout();
  window.history.replaceState(null, "", "/workflow");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ success: false }, { status: 401 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("sends guests to login from the roadmap checkbox, then lets them mark it after signing in", async () => {
  vi.spyOn(axios, "post").mockResolvedValue({ data: { success: true, user: student } });
  render(<App />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: toggleLabel }));
  await screen.findByRole("heading", { name: "Welcome back" });
  expect(localStorage.getItem(storageKey)).toBeNull();

  await user.type(screen.getByPlaceholderText("Email address"), "student@example.com");
  await user.type(screen.getByPlaceholderText("Password"), "fixture-password");
  await user.click(screen.getByRole("button", { name: "Log in" }));
  const toggle = await screen.findByRole("button", { name: toggleLabel });
  expect(localStorage.getItem(storageKey)).toBeNull();
  await user.click(toggle);
  expect(JSON.parse(localStorage.getItem(storageKey) || "{}")).toEqual({ [firstCheck]: true });
});

it("applies the same gate to study guide completion and hides existing ticks from guests", async () => {
  const existingProgress = JSON.stringify({ [firstCheck]: true });
  localStorage.setItem(storageKey, existingProgress);
  render(<App />);
  const user = userEvent.setup();

  await screen.findByRole("button", { name: toggleLabel });
  const studyButtons = screen.getAllByRole("button", { name: "Study topic" });
  await user.click(studyButtons[1]);
  await user.click(screen.getByRole("button", { name: "Mark studied & complete" }));
  await screen.findByRole("heading", { name: "Welcome back" });
  expect(localStorage.getItem(storageKey)).toBe(existingProgress);
});
