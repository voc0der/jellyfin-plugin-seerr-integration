using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.SeerrIntegration.Configuration;

/// <summary>
/// Seerr Integration plugin configuration.
/// </summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>
    /// What the menu hint says when the administrator has not written anything.
    /// </summary>
    public const string DefaultHintText = "Request movies and shows here";

    /// <summary>
    /// The longest hint the page shows. It sits by the menu button on a phone, so it stays short.
    /// </summary>
    public const int MaxHintTextLength = 80;

    /// <summary>
    /// Initializes a new instance of the <see cref="PluginConfiguration"/> class.
    /// </summary>
    public PluginConfiguration()
    {
        Enabled = true;
        HintText = DefaultHintText;
        HintRevision = 1;
    }

    /// <summary>
    /// Gets or sets a value indicating whether Jellyfin Web shows the Requests page.
    /// </summary>
    /// <remarks>
    /// Switching it off removes the page's loader from JavaScript Injector, so browsers stop
    /// loading the page on their next refresh. Requests themselves are always governed by
    /// Seerr Proxy and Seerr, never by this setting.
    /// </remarks>
    public bool Enabled { get; set; }

    /// <summary>
    /// Gets or sets a value indicating whether users are pointed to Requests with a small hint
    /// by the menu button, until they open Requests or close the hint.
    /// </summary>
    public bool HintEnabled { get; set; }

    /// <summary>
    /// Gets or sets what the hint says.
    /// </summary>
    public string HintText { get; set; }

    /// <summary>
    /// Gets or sets the hint's revision. Each user's browser remembers the revision they last
    /// dealt with, so raising it shows the hint again to everyone.
    /// </summary>
    public int HintRevision { get; set; }
}
