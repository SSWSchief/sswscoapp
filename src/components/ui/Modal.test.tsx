import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { Input, FormField, Select, Textarea } from "./Field";
import { Modal } from "./Modal";

describe("shared form and modal accessibility", () => {
  afterEach(cleanup);
  it("connects labels, hints, and invalid state", () => {
    render(
      <>
        <FormField label="Employee ID" error="Required"><Input /></FormField>
        <FormField label="Role" hint="Choose one"><Select><option>Driver</option></Select></FormField>
        <FormField label="Notes"><Textarea /></FormField>
      </>,
    );
    const input = screen.getByLabelText("Employee ID");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Required");
    expect(screen.getByLabelText("Role")).toHaveAccessibleDescription("Choose one");
    expect(screen.getByLabelText("Notes")).toBeInTheDocument();
  });

  it("moves focus into the dialog and closes with Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="Confirm change" footer={<Button>Save</Button>}><Input aria-label="Reason" /></Modal>);
    expect(screen.getByRole("dialog", { name: "Confirm change" })).toBeInTheDocument();
    expect(screen.getByLabelText("Close dialog")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("preserves input focus across parent state updates and uses the latest close callback", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    function Example() {
      const [open, setOpen] = React.useState(false);
      const [reference, setReference] = React.useState("");
      return (
        <>
          <Button onClick={() => setOpen(true)}>Open form</Button>
          <Modal open={open} title="Record payment" onClose={() => { onClose(reference); setOpen(false); }} footer={<Button>Save</Button>}>
            <Input aria-label="Reference" value={reference} onChange={(event) => setReference(event.target.value)} />
          </Modal>
        </>
      );
    }
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "Open form" });
    await user.click(trigger);
    const input = screen.getByLabelText("Reference");
    await user.click(input);
    await user.keyboard("12345");
    expect(input).toHaveValue("12345");
    expect(input).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledWith("12345");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Record payment" })).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });
  });
});
