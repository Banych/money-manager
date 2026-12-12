/**
 * Lets one confirm through until reset. A dialog's action button stays
 * clickable while the dialog closes, and a mutation's isPending only
 * arrives with a later render, so a quick second tap would send the action
 * again (issue 214). Reset it each time the question opens, never when it
 * closes: the action closes it before the second tap lands.
 */
export function confirmOnce() {
  let fired = false;
  return {
    run(action: () => void) {
      if (fired) return;
      fired = true;
      action();
    },
    reset() {
      fired = false;
    },
    done: () => fired,
  };
}
