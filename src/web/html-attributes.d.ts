import "react";

declare module "react" {
  interface ButtonHTMLAttributes<T> {
    interestfor?: string | undefined;
  }
}

declare global {
  interface InterestEvent extends Event {
    readonly source: HTMLElement | null;
  }

  interface HTMLElementEventMap {
    interest: InterestEvent;
  }

  interface HTMLElement {
    showPopover(options?: { source?: HTMLElement }): void;
  }
}
