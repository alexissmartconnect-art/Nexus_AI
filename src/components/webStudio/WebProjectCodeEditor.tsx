import React from 'react';
import { WebProjectFile } from './webStudioTypes';
import { SyntaxCodeEditor } from './SyntaxCodeEditor';

interface WebProjectCodeEditorProps {
  files: WebProjectFile[];
  onFilesChange: (files: WebProjectFile[]) => void;
  selectedFilePath: string;
  onSelectFilePath: (path: string) => void;
  hideSidebar?: boolean;
  className?: string;
}

export const WebProjectCodeEditor: React.FC<WebProjectCodeEditorProps> = ({
  files,
  onFilesChange,
  selectedFilePath,
  onSelectFilePath,
  hideSidebar = false,
  className = '',
}) => {
  return (
    <SyntaxCodeEditor
      files={files}
      onFilesChange={onFilesChange}
      selectedFilePath={selectedFilePath}
      onSelectFilePath={onSelectFilePath}
      hideSidebar={hideSidebar}
      className={className}
    />
  );
};
