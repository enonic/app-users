package com.enonic.xp.app.users.lib.idprovider;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import com.enonic.xp.app.ApplicationKey;
import com.enonic.xp.form.Form;
import com.enonic.xp.form.Input;
import com.enonic.xp.idprovider.IdProviderDescriptor;
import com.enonic.xp.idprovider.IdProviderDescriptorMode;
import com.enonic.xp.idprovider.IdProviderDescriptorService;
import com.enonic.xp.inputtype.InputTypeName;
import com.enonic.xp.testing.ScriptTestSupport;

public class GetIdProviderDescriptorHandlerTest
    extends ScriptTestSupport
{
    private static final String SCRIPT = "/com/enonic/xp/app/users/lib/idprovider/getIdProviderDescriptor-test.js";

    private static final ApplicationKey APP = ApplicationKey.from( "com.enonic.app.adfs" );

    private IdProviderDescriptorService descriptorService;

    @Override
    public void initialize()
        throws Exception
    {
        super.initialize();
        this.descriptorService = Mockito.mock( IdProviderDescriptorService.class );
        addService( IdProviderDescriptorService.class, this.descriptorService );
    }

    @Test
    public void testMixed()
    {
        Mockito.when( descriptorService.getDescriptor( APP ) ).thenReturn( descriptor( IdProviderDescriptorMode.MIXED, form() ) );

        runFunction( SCRIPT, "getMixed" );
    }

    @Test
    public void testLocal()
    {
        Mockito.when( descriptorService.getDescriptor( APP ) ).thenReturn( descriptor( IdProviderDescriptorMode.LOCAL, form() ) );

        runFunction( SCRIPT, "getLocal" );
    }

    @Test
    public void testExternal()
    {
        Mockito.when( descriptorService.getDescriptor( APP ) ).thenReturn( descriptor( IdProviderDescriptorMode.EXTERNAL, form() ) );

        runFunction( SCRIPT, "getExternal" );
    }

    @Test
    public void testNoMode()
    {
        Mockito.when( descriptorService.getDescriptor( APP ) ).thenReturn( descriptor( null, form() ) );

        runFunction( SCRIPT, "getWithoutMode" );
    }

    @Test
    public void testNoConfig()
    {
        Mockito.when( descriptorService.getDescriptor( APP ) ).thenReturn( descriptor( IdProviderDescriptorMode.MIXED, Form.empty() ) );

        runFunction( SCRIPT, "getWithoutConfig" );
    }

    @Test
    public void testNoDescriptor()
    {
        runFunction( SCRIPT, "getMissing" );
    }

    private static IdProviderDescriptor descriptor( final IdProviderDescriptorMode mode, final Form form )
    {
        final IdProviderDescriptor.Builder builder = IdProviderDescriptor.create().key( APP ).config( form );

        return mode == null ? builder.build() : builder.mode( mode ).build();
    }

    private static Form form()
    {
        final Input domain =
            Input.create().name( "appDomain" ).label( "Domain" ).inputType( InputTypeName.TEXT_LINE ).occurrences( 1, 1 ).build();

        return Form.create().addFormItem( domain ).build();
    }
}
