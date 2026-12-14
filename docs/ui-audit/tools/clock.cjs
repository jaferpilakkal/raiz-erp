// Sets "today" for one Node process: `new Date()` answers with CLOCK's moment, running on from there. `Date.now()`
// stays real, so a sign-in token still holds. Loaded by capture-hr.sh; never part of the app.
const Real = Date;
const started = Real.now();
globalThis.Date = new Proxy(Real, {
  construct(target, args, self) {
    if (args.length || !process.env.CLOCK) return Reflect.construct(target, args, self);
    return new Real(Real.parse(process.env.CLOCK) + Real.now() - started);
  },
});
