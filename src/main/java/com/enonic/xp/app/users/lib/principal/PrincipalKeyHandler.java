package com.enonic.xp.app.users.lib.principal;

import com.enonic.xp.security.PrincipalKey;

public final class PrincipalKeyHandler
{
    private String key;

    public void setKey( final String key )
    {
        this.key = key;
    }

    public boolean execute()
    {
        // The platform's own parser, the one lib-auth runs a key through before any lookup.
        try
        {
            PrincipalKey.from( key );
            return true;
        }
        catch ( IllegalArgumentException e )
        {
            return false;
        }
    }
}
