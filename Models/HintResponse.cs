namespace Jellyfin.Plugin.SeerrIntegration.Models;

/// <summary>
/// The menu hint as the Requests page shows it.
/// </summary>
public sealed class HintResponse
{
    /// <summary>
    /// Gets or sets a value indicating whether the hint is shown at all.
    /// </summary>
    public bool Enabled { get; set; }

    /// <summary>
    /// Gets or sets what the hint says.
    /// </summary>
    public string Text { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets the hint's revision. A user who dealt with an older revision sees it again.
    /// </summary>
    public int Revision { get; set; }
}
