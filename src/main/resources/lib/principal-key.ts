/**
 * Whether the platform parses a principal key. `getPrincipal` throws on a key it does not parse and on
 * a lookup that fails alike, so asking first is what tells them apart. Hence the bean: a pattern here
 * would be a second copy of `PrincipalKey.from`.
 */

type PrincipalKeyHandler = {
  setKey(value: string): void;
  execute(): boolean;
};

export function isPrincipalKey(key: string): boolean {
  const bean = __.newBean<PrincipalKeyHandler>(
    'com.enonic.xp.app.users.lib.principal.PrincipalKeyHandler',
  );
  bean.setKey(key);
  return bean.execute();
}
