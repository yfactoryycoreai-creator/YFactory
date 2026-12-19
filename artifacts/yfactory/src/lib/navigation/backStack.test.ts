import assert from "node:assert/strict";
import test from "node:test";
import {
  __resetBackStack,
  BACK_PRIORITY,
  dispatchBackNavigation,
  DOUBLE_BACK_EXIT_WINDOW_MS,
  getDoubleBackExitToastMessage,
  registerBackEntry,
  resetRootBackExitState,
} from "./backStack.ts";

test("dispatchBackNavigation dismisses layers by priority LIFO before root exit", () => {
  __resetBackStack();
  resetRootBackExitState();

  const order: string[] = [];
  const uSub = registerBackEntry({
    id: "sub",
    priority: BACK_PRIORITY.subView,
    viaHistory: false,
    close: () => order.push("sub"),
  });
  const uDrawer = registerBackEntry({
    id: "drawer",
    priority: BACK_PRIORITY.drawer,
    viaHistory: false,
    close: () => order.push("drawer"),
  });
  const uSheet = registerBackEntry({
    id: "sheet",
    priority: BACK_PRIORITY.sheet,
    viaHistory: true,
    close: () => order.push("sheet"),
  });
  const uPop = registerBackEntry({
    id: "popover",
    priority: BACK_PRIORITY.popover,
    viaHistory: true,
    close: () => order.push("popover"),
  });

  assert.equal(dispatchBackNavigation("native", { now: 100 }), "closed");
  assert.equal(dispatchBackNavigation("native", { now: 200 }), "closed");
  assert.equal(dispatchBackNavigation("native", { now: 300 }), "closed");
  assert.equal(dispatchBackNavigation("native", { now: 400 }), "closed");
  assert.deepEqual(order, ["popover", "sheet", "drawer", "sub"]);

  uSub();
  uDrawer();
  uSheet();
  uPop();
});

test("dispatchBackNavigation enforces 2s double-back exit guard at root", () => {
  __resetBackStack();
  resetRootBackExitState();

  const toasts: string[] = [];
  let exits = 0;
  const baseOpts = {
    locale: "en",
    onToast: (m: string) => toasts.push(m),
    onExit: () => {
      exits += 1;
    },
  };

  // First press -> toast
  assert.equal(dispatchBackNavigation("native", { ...baseOpts, now: 1000 }), "toast");
  assert.equal(exits, 0);
  assert.deepEqual(toasts, ["Press back again to exit"]);

  // Second press after window expired -> toast again
  assert.equal(
    dispatchBackNavigation("native", {
      ...baseOpts,
      now: 1000 + DOUBLE_BACK_EXIT_WINDOW_MS + 1,
    }),
    "toast",
  );
  assert.equal(exits, 0);
  assert.equal(toasts.length, 2);

  // Third press within window -> exit
  assert.equal(
    dispatchBackNavigation("native", {
      ...baseOpts,
      now: 1000 + DOUBLE_BACK_EXIT_WINDOW_MS + 500,
    }),
    "exit",
  );
  assert.equal(exits, 1);

  // After exiting, next press starts fresh with toast
  assert.equal(dispatchBackNavigation("native", { ...baseOpts, now: 9000 }), "toast");
  assert.equal(exits, 1);
});

test("getDoubleBackExitToastMessage localizes ar, fr, and en", () => {
  assert.equal(getDoubleBackExitToastMessage("ar-TN"), "اضغط مرة أخرى للخروج");
  assert.equal(getDoubleBackExitToastMessage("fr-FR"), "Appuyez à nouveau pour quitter");
  assert.equal(getDoubleBackExitToastMessage("en-US"), "Press back again to exit");
});
