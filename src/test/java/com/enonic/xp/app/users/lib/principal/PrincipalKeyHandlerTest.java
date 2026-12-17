package com.enonic.xp.app.users.lib.principal;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

public class PrincipalKeyHandlerTest
{
    @Test
    public void acceptsEveryPrincipalType()
    {
        assertTrue( parses( "user:system:alice" ) );
        assertTrue( parses( "group:store:editors" ) );
        assertTrue( parses( "role:system.admin" ) );
    }

    @Test
    public void refusesAKeyOfTheWrongShape()
    {
        assertFalse( parses( "" ) );
        assertFalse( parses( "alice" ) );
        assertFalse( parses( "user:alice" ) );
        assertFalse( parses( "role:system:admin" ) );
        assertFalse( parses( "team:system:alice" ) );
    }

    @Test
    public void refusesAnIdTheValidatorRejects()
    {
        assertFalse( parses( "role:not valid" ) );
        assertFalse( parses( "user:system:<alice>" ) );
    }

    @Test
    public void refusesAnIdProviderTheValidatorRejects()
    {
        assertFalse( parses( "user:not valid:alice" ) );
    }

    @Test
    public void refusesTheReservedIdProvider()
    {
        assertFalse( parses( "user:roles:alice" ) );
    }

    private static boolean parses( final String key )
    {
        final PrincipalKeyHandler handler = new PrincipalKeyHandler();
        handler.setKey( key );
        return handler.execute();
    }
}
