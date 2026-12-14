using System;
using System.Collections.Generic;
using System.IO;
using System.Windows.Forms;
using FileDialog.Models;
using FileDialog.Utils;

namespace FileDialog
{
    public partial class FormFileDialog : Form
    {
        private InputModel _input;
        public string SelectedPath => txtPath.Text;
        public string SelectedFileName => txtFilename.Text;

        public FormFileDialog(InputModel input)
        {
            InitializeComponent();
            _input = input;

            if(_input.lastPaths != null)
            {
                lstHistory.Items.AddRange(_input.lastPaths.ToArray());
                if(_input.lastPaths.Count > 0)
                    lstHistory.SelectedIndex = 0;
            }

            txtFilename.Text = _input.suggestedName ?? "file.dat";
        }

        private void btnChoose_Click(object sender, EventArgs e)
        {
            using(var fbd = new FolderBrowserDialog())
            {
                fbd.Description = "Wähle einen Ordner für den Download";
                if(fbd.ShowDialog() == DialogResult.OK)
                {
                    txtPath.Text = fbd.SelectedPath;
                }
            }
        }

        private void btnOK_Click(object sender, EventArgs e)
        {
            if(!PathValidator.IsAllowed(txtPath.Text, _input.allowedRoots))
            {
                MessageBox.Show("Der ausgewählte Pfad ist nicht erlaubt.", "Fehler", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            DialogResult = DialogResult.OK;
            Close();
        }

        private void btnCancel_Click(object sender, EventArgs e)
        {
            DialogResult = DialogResult.Cancel;
            Close();
        }

        private void lstHistory_SelectedIndexChanged(object sender, EventArgs e)
        {
            if(lstHistory.SelectedItem != null)
                txtPath.Text = lstHistory.SelectedItem.ToString();
        }
    }
}
