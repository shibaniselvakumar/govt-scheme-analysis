import DocumentUpload from './DocumentUpload'
import DocumentsSystemView from '../SystemUI/DocumentsSystemView'
import PageView from '../SystemUI/PageView'

function DocumentValidationPage() {
  return (
    <PageView system={<DocumentsSystemView />}>
      <DocumentUpload />
    </PageView>
  )
}

export default DocumentValidationPage
