import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "../store/useAuthStore";
import Navbar from "./Navbar";

describe("Navbar", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ user: null, isAuthenticated: false });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("keeps logout available when revocation fails", async () => {
    useAuthStore.setState({ user: { id: "fixture-user", username: "Learner", role: "STUDENT" }, isAuthenticated: true });
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ success: false }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ success: true }));
    vi.stubGlobal("fetch", request);
    render(<MemoryRouter><Navbar /></MemoryRouter>);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Logout" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not sign out");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    await user.click(screen.getByRole("button", { name: "Logout" }));
    expect(screen.getByRole("link", { name: "Log in" })).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    );

    const results = await axe(container);
    expect(results.violations).toHaveLength(0);
  });

  it("shows the Career Guider navigation and closes the menu on Escape", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/practice"]}>
        <Navbar />
      </MemoryRouter>,
    );

    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Career Guider" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Practice" })).toHaveAttribute("aria-current", "page");
    const toggle = screen.getByRole("button", { name: "Open navigation menu" });
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });
});
