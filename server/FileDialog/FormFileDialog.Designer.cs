namespace FileDialog
{
    partial class FormFileDialog
    {
        private System.ComponentModel.IContainer components = null;
        private System.Windows.Forms.ListBox lstHistory;
        private System.Windows.Forms.TextBox txtPath;
        private System.Windows.Forms.TextBox txtFilename;
        private System.Windows.Forms.Button btnChoose;
        private System.Windows.Forms.Button btnOK;
        private System.Windows.Forms.Button btnCancel;
        private System.Windows.Forms.Label lblHelp;

        private void InitializeComponent()
        {
            this.lstHistory = new System.Windows.Forms.ListBox();
            this.txtPath = new System.Windows.Forms.TextBox();
            this.txtFilename = new System.Windows.Forms.TextBox();
            this.btnChoose = new System.Windows.Forms.Button();
            this.btnOK = new System.Windows.Forms.Button();
            this.btnCancel = new System.Windows.Forms.Button();
            this.lblHelp = new System.Windows.Forms.Label();
            this.SuspendLayout();

            // lstHistory
            this.lstHistory.FormattingEnabled = true;
            this.lstHistory.Location = new System.Drawing.Point(12,12);
            this.lstHistory.Size = new System.Drawing.Size(360,100);
            this.lstHistory.SelectedIndexChanged += new System.EventHandler(this.lstHistory_SelectedIndexChanged);

            // txtPath
            this.txtPath.Location = new System.Drawing.Point(12,120);
            this.txtPath.Size = new System.Drawing.Size(280,20);

            // btnChoose
            this.btnChoose.Text = "Wählen...";
            this.btnChoose.Location = new System.Drawing.Point(300,118);
            this.btnChoose.Click += new System.EventHandler(this.btnChoose_Click);

            // txtFilename
            this.txtFilename.Location = new System.Drawing.Point(12,150);
            this.txtFilename.Size = new System.Drawing.Size(360,20);

            // btnOK
            this.btnOK.Text = "OK";
            this.btnOK.Location = new System.Drawing.Point(200, 180);
            this.btnOK.Click += new System.EventHandler(this.btnOK_Click);

            // btnCancel
            this.btnCancel.Text = "Abbrechen";
            this.btnCancel.Location = new System.Drawing.Point(280,180);
            this.btnCancel.Click += new System.EventHandler(this.btnCancel_Click);

            // lblHelp
            this.lblHelp.Text = "Browser kann keinen lokalen Pfad liefern — dieser Dialog speichert nur auf deinem Rechner.";
            this.lblHelp.Location = new System.Drawing.Point(12,210);
            this.lblHelp.Size = new System.Drawing.Size(360,20);

            // Form
            this.ClientSize = new System.Drawing.Size(384,240);
            this.Controls.Add(this.lstHistory);
            this.Controls.Add(this.txtPath);
            this.Controls.Add(this.btnChoose);
            this.Controls.Add(this.txtFilename);
            this.Controls.Add(this.btnOK);
            this.Controls.Add(this.btnCancel);
            this.Controls.Add(this.lblHelp);
            this.Text = "USC - Speicherort wählen";
            this.StartPosition = System.Windows.Forms.FormStartPosition.CenterScreen;
            this.ResumeLayout(false);
            this.PerformLayout();
        }
    }
}
