using Jellyfin.Plugin.SeerrIntegration.Api;
using Jellyfin.Plugin.SeerrIntegration.Browser;
using Jellyfin.Plugin.SeerrIntegration.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NSubstitute;

namespace Jellyfin.Plugin.SeerrIntegration.Tests;

[Collection("PluginInstance")]
public class SeerrIntegrationControllerTests
{
    [Fact]
    public void GetClientFile_ServesThePageScript()
    {
        var controller = CreateController(PluginStatus.Active);

        var result = Assert.IsType<FileStreamResult>(controller.GetClientFile("seerr-integration.js", null));

        Assert.Equal("application/javascript; charset=utf-8", result.ContentType);
        using var reader = new StreamReader(result.FileStream);
        var script = reader.ReadToEnd();
        Assert.Contains("window.SeerrIntegration", script, StringComparison.Ordinal);
        Assert.Equal("nosniff", controller.Response.Headers.XContentTypeOptions.ToString());
    }

    [Fact]
    public void GetClientFile_CachesTheCurrentVersionForGood()
    {
        var controller = CreateController(PluginStatus.Active);

        controller.GetClientFile("seerr-integration.js", BrowserScriptRegistrar.GetVersion());

        Assert.Equal("private, max-age=31536000, immutable", controller.Response.Headers.CacheControl.ToString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("0.0.0.1")]
    public void GetClientFile_RevalidatesAnyOtherVersion(string? version)
    {
        var controller = CreateController(PluginStatus.Active);

        controller.GetClientFile("seerr-integration.js", version);

        Assert.Equal("no-cache", controller.Response.Headers.CacheControl.ToString());
    }

    [Theory]
    [InlineData("seerr-integration.css")]
    [InlineData("bootstrap.js")]
    [InlineData("..%2Fconfigpage.html")]
    [InlineData("Jellyfin.Plugin.SeerrIntegration.Configuration.configPage.html")]
    public void GetClientFile_RefusesAnythingOutsideTheAllowlist(string fileName)
    {
        var controller = CreateController(PluginStatus.Active);

        Assert.IsType<NotFoundResult>(controller.GetClientFile(fileName, null));
    }

    [Theory]
    [InlineData(PluginStatus.Disabled)]
    [InlineData(PluginStatus.Restart)]
    [InlineData(PluginStatus.Malfunctioned)]
    public void GetClientFile_StopsServingWhenThePluginIsNotActive(PluginStatus status)
    {
        var controller = CreateController(status);

        Assert.IsType<NotFoundResult>(controller.GetClientFile("seerr-integration.js", null));
    }

    [Fact]
    public void GetClientFile_FailsClosedWithoutAPluginRecord()
    {
        var manager = Substitute.For<IPluginManager>();
        manager.Plugins.Returns(Array.Empty<LocalPlugin>());
        var controller = CreateController(manager);

        Assert.IsType<NotFoundResult>(controller.GetClientFile("seerr-integration.js", null));
    }

    [Fact]
    public void GetRegistration_ReportsTheLoaderAndTheProxy()
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration { Enabled = true });
        var manager = Manager(PluginStatus.Active, proxyStatus: PluginStatus.Active);
        var controller = CreateController(manager);

        var result = controller.GetRegistration().Value!;

        Assert.True(result.Enabled);
        Assert.Equal("Pending", result.LoaderState);
        Assert.True(result.SeerrProxyInstalled);
        Assert.True(result.SeerrProxyActive);
        Assert.Equal(BrowserScriptRegistrar.GetVersion(), result.Version);
    }

    [Fact]
    public void GetRegistration_ReportsAnInactiveProxy()
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration());
        var controller = CreateController(Manager(PluginStatus.Active, proxyStatus: PluginStatus.Disabled));

        var result = controller.GetRegistration().Value!;

        Assert.True(result.SeerrProxyInstalled);
        Assert.False(result.SeerrProxyActive);
    }

    [Fact]
    public void GetRegistration_ReportsAMissingProxy()
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration());
        var controller = CreateController(Manager(PluginStatus.Active, proxyStatus: null));

        var result = controller.GetRegistration().Value!;

        Assert.False(result.SeerrProxyInstalled);
        Assert.False(result.SeerrProxyActive);
    }

    [Fact]
    public void GetRegistration_StopsAnsweringWhenThePluginIsNotActive()
    {
        var controller = CreateController(PluginStatus.Disabled);

        Assert.IsType<NotFoundResult>(controller.GetRegistration().Result);
    }

    [Fact]
    public void GetHint_IsOffUntilTheAdministratorSwitchesItOn()
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration());
        var controller = CreateController(PluginStatus.Active);

        var result = controller.GetHint().Value!;

        Assert.False(result.Enabled);
        Assert.Equal(PluginConfiguration.DefaultHintText, result.Text);
        Assert.Equal(1, result.Revision);
        Assert.Equal("no-store", controller.Response.Headers.CacheControl.ToString());
    }

    [Fact]
    public void GetHint_ReportsTheAdministratorsHint()
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration { HintEnabled = true, HintText = "  Ask for films here  ", HintRevision = 3 });
        var controller = CreateController(PluginStatus.Active);

        var result = controller.GetHint().Value!;

        Assert.True(result.Enabled);
        Assert.Equal("Ask for films here", result.Text);
        Assert.Equal(3, result.Revision);
    }

    [Fact]
    public void GetHint_IsOffWhileTheRequestsPageIsSwitchedOff()
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration { Enabled = false, HintEnabled = true });
        var controller = CreateController(PluginStatus.Active);

        Assert.False(controller.GetHint().Value!.Enabled);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void GetHint_SaysTheDefaultWhenTheTextIsBlank(string? text)
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration { HintEnabled = true, HintText = text! });
        var controller = CreateController(PluginStatus.Active);

        Assert.Equal(PluginConfiguration.DefaultHintText, controller.GetHint().Value!.Text);
    }

    [Fact]
    public void GetHint_CutsALongHintShort()
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration { HintEnabled = true, HintText = new string('a', 200) });
        var controller = CreateController(PluginStatus.Active);

        Assert.Equal(PluginConfiguration.MaxHintTextLength, controller.GetHint().Value!.Text.Length);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-4)]
    public void GetHint_NeverGoesBelowTheFirstRevision(int revision)
    {
        PluginTestHost.WithConfiguration(new PluginConfiguration { HintRevision = revision });
        var controller = CreateController(PluginStatus.Active);

        Assert.Equal(1, controller.GetHint().Value!.Revision);
    }

    [Fact]
    public void GetHint_StopsAnsweringWhenThePluginIsNotActive()
    {
        var controller = CreateController(PluginStatus.Disabled);

        Assert.IsType<NotFoundResult>(controller.GetHint().Result);
    }

    // Controllers are routed before the plugin instance exists while Jellyfin starts.
    [Fact]
    public void GetHint_WithoutThePluginLoaded_IsOff()
    {
        var previous = Plugin.Instance;
        typeof(Plugin).GetProperty(nameof(Plugin.Instance))!.SetValue(null, null);
        try
        {
            var controller = CreateController(PluginStatus.Active);

            var result = controller.GetHint().Value!;

            Assert.False(result.Enabled);
            Assert.Equal(PluginConfiguration.DefaultHintText, result.Text);
        }
        finally
        {
            typeof(Plugin).GetProperty(nameof(Plugin.Instance))!.SetValue(null, previous);
        }
    }

    private static SeerrIntegrationController CreateController(PluginStatus status)
        => CreateController(Manager(status, proxyStatus: PluginStatus.Active));

    private static SeerrIntegrationController CreateController(IPluginManager manager)
    {
        var registrar = new BrowserScriptRegistrar(
            new JavaScriptInjectorBridge(() => null),
            () => string.Empty,
            new ListLogger<BrowserScriptRegistrar>());
        return new SeerrIntegrationController(manager, registrar)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
    }

    private static IPluginManager Manager(PluginStatus status, PluginStatus? proxyStatus)
    {
        var plugins = new List<LocalPlugin>
        {
            new("/plugins/seerr-integration", true, new PluginManifest
            {
                Id = Plugin.PluginId,
                Name = "Seerr Integration",
                Version = "1.0.0.0",
                Status = status
            })
        };
        if (proxyStatus is not null)
        {
            plugins.Add(new LocalPlugin("/plugins/seerr-proxy", true, new PluginManifest
            {
                Id = SeerrProxyPlugin.Id,
                Name = "Seerr Proxy",
                Version = "1.0.0.15",
                Status = proxyStatus.Value
            }));
        }

        var manager = Substitute.For<IPluginManager>();
        manager.Plugins.Returns(plugins);
        return manager;
    }
}
