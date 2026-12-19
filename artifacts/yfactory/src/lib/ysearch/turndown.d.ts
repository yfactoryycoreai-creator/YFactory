declare module "turndown" {
  export interface TurndownOptions {
    headingStyle?: "setext" | "atx";
    hr?: string;
    bulletListMarker?: "-" | "+" | "*";
    codeBlockStyle?: "indented" | "fenced";
    fence?: "```" | "~~~";
    emDelimiter?: "_" | "*";
    strongDelimiter?: "**" | "__";
    linkStyle?: "inlined" | "referenced";
    linkReferenceStyle?: "full" | "collapsed" | "shortcut";
    preformattedCode?: boolean;
  }

  export type TagName = string;
  export type Filter =
    | TagName
    | TagName[]
    | ((node: HTMLElement, options: TurndownOptions) => boolean);

  export default class TurndownService {
    constructor(options?: TurndownOptions);
    turndown(input: string | HTMLElement | Document | DocumentFragment): string;
    remove(filter: Filter): this;
    keep(filter: Filter): this;
    addRule(
      key: string,
      rule: {
        filter: Filter;
        replacement: (
          content: string,
          node: HTMLElement,
          options: TurndownOptions,
        ) => string;
      },
    ): this;
  }
}
