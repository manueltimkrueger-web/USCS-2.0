using System.Collections.Generic;

namespace FileDialog.Models
{
    public class InputModel
    {
        public string suggestedName { get; set; }
        public string type { get; set; }
        public List<string> lastPaths { get; set; }
        public List<string> allowedRoots { get; set; }
        public string locale { get; set; }
        public Options options { get; set; }
    }

    public class Options
    {
        public bool allowNewPath { get; set; }
        public bool showCreateFolder { get; set; }
    }
}