import {Button, ButtonText} from '#/components/Button'
import {
  useDeviceGeolocationApi,
  useRequestDeviceGeolocation,
} from '#/geolocation'

export default function LocationStory() {
  const requestDeviceGeolocation = useRequestDeviceGeolocation()
  const {setDeviceGeolocation} = useDeviceGeolocationApi()

  return (
    <Button
      color="primary_subtle"
      size="large"
      onPress={() => {
        void requestDeviceGeolocation().then(req => {
          if (req.granted && req.location) {
            setDeviceGeolocation(req.location)
          }
        })
      }}
      label="Get GPS Location">
      <ButtonText>Get GPS Location</ButtonText>
    </Button>
  )
}
