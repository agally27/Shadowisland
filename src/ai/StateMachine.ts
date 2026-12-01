/**
 * Minimal finite state machine. A state's `update` may return the id of the
 * next state to transition to.
 */
export interface State<C, Id extends string> {
  readonly id: Id;
  enter?(ctx: C): void;
  update(ctx: C, dt: number): Id | void;
  exit?(ctx: C): void;
}

export class StateMachine<C, Id extends string> {
  private current: State<C, Id>;
  private elapsed = 0;

  constructor(
    private readonly ctx: C,
    private readonly states: Record<Id, State<C, Id>>,
    initial: Id,
  ) {
    this.current = states[initial];
    this.current.enter?.(ctx);
  }

  get state(): Id {
    return this.current.id;
  }

  /** Seconds spent in the current state. */
  get timeInState(): number {
    return this.elapsed;
  }

  change(id: Id): void {
    if (id === this.current.id) return;
    this.current.exit?.(this.ctx);
    this.current = this.states[id];
    this.elapsed = 0;
    this.current.enter?.(this.ctx);
  }

  update(dt: number): void {
    this.elapsed += dt;
    const next = this.current.update(this.ctx, dt);
    if (next && next !== this.current.id) this.change(next);
  }
}
