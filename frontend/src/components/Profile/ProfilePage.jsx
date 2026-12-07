import ProfileCitizen from './ProfileCitizen'
import ProfileSystemView from '../SystemUI/ProfileSystemView'
import PageView from '../SystemUI/PageView'

function ProfilePage() {
  return (
    <PageView system={<ProfileSystemView />}>
      <ProfileCitizen />
    </PageView>
  )
}

export default ProfilePage
