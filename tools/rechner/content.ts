import { kernDaten, loadContent, mitEigenenInhalten, type Content } from '@faden/content'

/** Content the calculator injects at build time (scripts/rechner.ts): the platform's own maps, encounters, characters… */
export type InjectedContent = Parameters<typeof mitEigenenInhalten>[1]

/**
 * Built-in rules data plus the injected content. Custom abilities and combat arts are added to the built-in ones;
 * a plain object spread would replace them and break validation of every class.
 */
export const calculatorContent = (injected: InjectedContent): Content => loadContent(mitEigenenInhalten(kernDaten(), injected))
