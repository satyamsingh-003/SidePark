import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ImagePlus,
  Lock,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createParkingListing,
  deleteParkingListingPhoto,
  fetchPrivateListingAccess,
  generateParkingListingId,
  updateOwnerParkingListing,
  uploadParkingListingPhoto,
} from '../firebase/client';
import type { ParkingListing, SupportedVehicleType, UserProfile } from '../types/parking';
import {
  canPublishBookableListing,
  getEffectiveListingStatus,
  getEffectiveSupportedVehicles,
  NAGPUR_LANDMARKS,
  validateListingFormInput,
} from '../utils/parkingLogic';

interface SideParkShareModalProps {
  isOpen: boolean;
  user: UserProfile | null;
  editingListing?: ParkingListing | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onOpenOwnerOnboarding: () => void;
  onListingCreated: (listingId: string) => void;
}

const PRESET_IMAGES = [
  {
    label: 'Covered Residential Driveway',
    url: '/src/assets/images/parking_residential_laxminagar_1797416489094.jpg',
  },
  {
    label: 'Private Bungalow Carport',
    url: '/src/assets/images/sidepark_share_driveway_1797416506313.jpg',
  },
  {
    label: 'Commercial Surface Bay',
    url: '/src/assets/images/parking_commercial_sitabuldi_1797416486974.jpg',
  },
  {
    label: 'Covered Garage Bay',
    url: '/src/assets/images/parking_premium_mihan_1797416489674.jpg',
  },
];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const VEHICLE_OPTIONS: Array<{ id: SupportedVehicleType; label: string }> = [
  { id: 'two_wheeler', label: 'Two-wheeler' },
  { id: 'car', label: 'Car' },
  { id: 'suv', label: 'SUV' },
];

const SECURITY_OPTIONS = [
  'CCTV Surveillance',
  'Gated Entry',
  '24/7 Security Guard',
  'Well-Lit Area',
  'Boundary Wall',
  'Boom Barrier',
  'EV Charging Ready',
];

export function SideParkShareModal({
  isOpen,
  user,
  editingListing = null,
  onClose,
  onRequireAuth,
  onOpenOwnerOnboarding,
  onListingCreated,
}: SideParkShareModalProps) {
  const [draftListingId, setDraftListingId] = useState<string>(() => generateParkingListingId());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [propertyType, setPropertyType] = useState<'residential' | 'commercial'>('residential');
  const [parkingType, setParkingType] = useState<'covered' | 'open'>('covered');
  const [supportedVehicles, setSupportedVehicles] = useState<SupportedVehicleType[]>(['car']);
  const [totalSpaces, setTotalSpaces] = useState(1);
  const [selectedLandmark, setSelectedLandmark] = useState(NAGPUR_LANDMARKS[1].name);
  const [city, setCity] = useState('Nagpur');
  const [latitude, setLatitude] = useState<number>(NAGPUR_LANDMARKS[1].latitude);
  const [longitude, setLongitude] = useState<number>(NAGPUR_LANDMARKS[1].longitude);
  const [exactAddress, setExactAddress] = useState('');
  const [accessInstructions, setAccessInstructions] = useState('');
  const [loadingPrivateAccess, setLoadingPrivateAccess] = useState(false);
  const [pricePerHour, setPricePerHour] = useState(40);
  const [pricePerDay, setPricePerDay] = useState(240);
  const [availableDays, setAvailableDays] = useState<string[]>([
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
  ]);
  const [timeSlots, setTimeSlots] = useState('9 AM – 6 PM');
  const [photos, setPhotos] = useState<string[]>([PRESET_IMAGES[0].url]);
  const [securityFeatures, setSecurityFeatures] = useState<string[]>([
    'Gated Entry',
    'Well-Lit Area',
  ]);
  const [ownerConfirmedRights, setOwnerConfirmedRights] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] = useState<'draft' | 'pending_approval' | 'save' | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const pickerMapContainerRef = useRef<HTMLDivElement | null>(null);
  const pickerMapRef = useRef<L.Map | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);

  const isEditMode = Boolean(editingListing);
  const activeListingId = editingListing?.id || draftListingId;
  const effectiveEditStatus = editingListing ? getEffectiveListingStatus(editingListing) : null;
  const isEditingLiveVerified = Boolean(
    editingListing &&
      editingListing.verificationStatus === 'verified' &&
      !editingListing.suspendedByAdmin &&
      (effectiveEditStatus === 'approved' ||
        effectiveEditStatus === 'paused' ||
        effectiveEditStatus === 'unavailable')
  );

  // Initialize / reset state when modal opens or editingListing changes
  useEffect(() => {
    if (!isOpen) return;
    setErrors([]);
    setSuccessMsg(null);
    setPhotoError(null);

    if (editingListing) {
      setTitle(editingListing.title);
      setDescription(editingListing.description);
      setPropertyType(
        editingListing.propertyType === 'commercial' ? 'commercial' : 'residential'
      );
      setParkingType(editingListing.parkingType);
      setSupportedVehicles(getEffectiveSupportedVehicles(editingListing));
      setTotalSpaces(editingListing.totalSpaces);
      setSelectedLandmark(editingListing.approxArea || NAGPUR_LANDMARKS[1].name);
      setCity(editingListing.city || 'Nagpur');
      setLatitude(editingListing.latitude);
      setLongitude(editingListing.longitude);
      setPricePerHour(editingListing.pricePerHour);
      setPricePerDay(editingListing.pricePerDay);
      setAvailableDays(
        editingListing.availableDays.length > 0
          ? editingListing.availableDays
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
      );
      setTimeSlots(editingListing.timeSlots || '9 AM – 6 PM');
      setPhotos(
        editingListing.photos && editingListing.photos.length > 0
          ? editingListing.photos
          : [editingListing.imageUrl || PRESET_IMAGES[0].url]
      );
      setSecurityFeatures(editingListing.securityFeatures ?? []);
      setOwnerConfirmedRights(Boolean(editingListing.ownerConfirmedRights));
      setExactAddress('');
      setAccessInstructions('');

      let active = true;
      setLoadingPrivateAccess(true);
      fetchPrivateListingAccess(editingListing.id)
        .then((priv) => {
          if (!active || !priv) return;
          setExactAddress(priv.exactAddress || '');
          setAccessInstructions(priv.accessInstructions || '');
        })
        .catch(() => {
          // Owner may fill address if privateAccess wasn't created yet
        })
        .finally(() => {
          if (active) setLoadingPrivateAccess(false);
        });
      return () => {
        active = false;
      };
    }

    // Create mode fresh defaults
    const defaultLm = NAGPUR_LANDMARKS[1];
    setDraftListingId(generateParkingListingId());
    setTitle('');
    setDescription('');
    setPropertyType('residential');
    setParkingType('covered');
    setSupportedVehicles(['car']);
    setTotalSpaces(1);
    setSelectedLandmark(defaultLm.name);
    setCity('Nagpur');
    setLatitude(Number((defaultLm.latitude + 0.0014).toFixed(5)));
    setLongitude(Number((defaultLm.longitude - 0.0011).toFixed(5)));
    setExactAddress('');
    setAccessInstructions('');
    setPricePerHour(40);
    setPricePerDay(240);
    setAvailableDays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    setTimeSlots('9 AM – 6 PM');
    setPhotos([PRESET_IMAGES[0].url]);
    setSecurityFeatures(['Gated Entry', 'Well-Lit Area']);
    setOwnerConfirmedRights(false);
  }, [isOpen, editingListing]);

  const canPublish = canPublishBookableListing(user);

  // Initialize interactive Leaflet mini-map picker when form body is rendered
  useEffect(() => {
    if (!isOpen || (user && !canPublish)) return;
    const container = pickerMapContainerRef.current;
    if (!container || pickerMapRef.current) return;

    const map = L.map(container, {
      center: [latitude, longitude],
      zoom: 14,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'sidepark-picker-pin',
      iconSize: [28, 36],
      iconAnchor: [14, 36],
      html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#00A99D;border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(11,31,51,0.35);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);color:#fff;font-weight:700;font-size:11px;">P</span></div>`,
    });

    const marker = L.marker([latitude, longitude], {
      icon: pinIcon,
      draggable: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setLatitude(Number(pos.lat.toFixed(5)));
      setLongitude(Number(pos.lng.toFixed(5)));
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const nextLat = Number(ev.latlng.lat.toFixed(5));
      const nextLng = Number(ev.latlng.lng.toFixed(5));
      marker.setLatLng([nextLat, nextLng]);
      setLatitude(nextLat);
      setLongitude(nextLng);
    });

    pickerMapRef.current = map;
    pickerMarkerRef.current = marker;

    setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      map.remove();
      pickerMapRef.current = null;
      pickerMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, Boolean(user), canPublish]);

  // Sync pin position when latitude/longitude state updates from inputs or landmark selection
  useEffect(() => {
    const map = pickerMapRef.current;
    const marker = pickerMarkerRef.current;
    if (!map || !marker) return;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    marker.setLatLng([latitude, longitude]);
    map.panTo([latitude, longitude], { animate: true });
  }, [latitude, longitude]);

  if (!isOpen) return null;

  const toggleDay = (day: string) => {
    setAvailableDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const toggleVehicle = (veh: SupportedVehicleType) => {
    setSupportedVehicles((prev) =>
      prev.includes(veh) ? prev.filter((v) => v !== veh) : [...prev, veh]
    );
  };

  const toggleSecurityFeature = (feature: string) => {
    setSecurityFeatures((prev) =>
      prev.includes(feature) ? prev.filter((f) => f !== feature) : [...prev, feature]
    );
  };

  const handleLocalityChange = (localityName: string) => {
    setSelectedLandmark(localityName);
    const lm = NAGPUR_LANDMARKS.find((l) => l.name === localityName);
    if (lm) {
      const latOffset = propertyType === 'residential' ? 0.0014 : 0.0005;
      const lngOffset = propertyType === 'residential' ? -0.0011 : 0.0006;
      setLatitude(Number((lm.latitude + latOffset).toFixed(5)));
      setLongitude(Number((lm.longitude + lngOffset).toFixed(5)));
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!user) {
      onRequireAuth();
      return;
    }

    setPhotoError(null);
    const remainingSlots = Math.max(0, 6 - photos.length);
    if (remainingSlots === 0) {
      setPhotoError('You can attach up to 6 photos per parking listing.');
      e.target.value = '';
      return;
    }

    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selectedFiles) {
        const url = await uploadParkingListingPhoto(user.uid, activeListingId, file);
        uploadedUrls.push(url);
      }
      setPhotos((prev) => [...prev, ...uploadedUrls].slice(0, 6));
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Photo upload failed. Check Firebase Storage configuration or select a preset photo.'
      );
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleRemovePhoto = async (index: number) => {
    const targetUrl = photos[index];
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
    if (targetUrl && targetUrl.includes('firebasestorage.googleapis.com')) {
      try {
        await deleteParkingListingPhoto(targetUrl);
      } catch {
        // Non-blocking cleanup
      }
    }
  };

  const handleSetCoverPhoto = (index: number) => {
    setPhotos((prev) => {
      if (index <= 0 || index >= prev.length) return prev;
      const chosen = prev[index];
      return [chosen, ...prev.filter((_, idx) => idx !== index)];
    });
  };

  const handleAddPresetPhoto = (url: string) => {
    setPhotoError(null);
    setPhotos((prev) => {
      if (prev.includes(url)) return prev;
      if (prev.length >= 6) {
        setPhotoError('Maximum 6 photos allowed. Remove one before adding another.');
        return prev;
      }
      return [...prev, url];
    });
  };

  const submitWithIntent = async (intent: 'draft' | 'pending_approval' | 'save') => {
    setErrors([]);
    setSuccessMsg(null);

    if (!user) {
      onRequireAuth();
      return;
    }

    if (!canPublish) {
      setErrors([
        'Only verified Parking Owners can create or edit parking listings. Complete Owner Onboarding and wait for Admin verification first.',
      ]);
      return;
    }

    const validation = validateListingFormInput({
      title,
      description,
      approxArea: selectedLandmark,
      exactAddress,
      city,
      latitude: Number(latitude),
      longitude: Number(longitude),
      supportedVehicleTypes: supportedVehicles,
      availableDays,
      timeSlots,
      accessInstructions,
      pricePerHour: Number(pricePerHour),
      pricePerDay: Number(pricePerDay),
      totalSpaces: Number(totalSpaces),
      ownerConfirmedRights,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSubmittingAction(intent);
    try {
      const cleanPhotos = photos.length > 0 ? photos : [PRESET_IMAGES[0].url];

      if (editingListing) {
        await updateOwnerParkingListing({
          listing: editingListing,
          title,
          description,
          propertyType,
          parkingType,
          supportedVehicleTypes: supportedVehicles,
          totalSpaces: Number(totalSpaces),
          pricePerHour: Number(pricePerHour),
          pricePerDay: Number(pricePerDay),
          approxArea: selectedLandmark,
          city,
          exactAddress,
          accessInstructions,
          latitude: Number(latitude),
          longitude: Number(longitude),
          photos: cleanPhotos,
          securityFeatures,
          availableDays,
          timeSlots,
          targetStatus: intent === 'save' ? undefined : intent,
        });

        setSuccessMsg(
          intent === 'draft'
            ? 'Listing saved as Draft.'
            : intent === 'pending_approval'
            ? 'Listing updated and submitted for Admin approval.'
            : 'Parking listing updated successfully.'
        );
        onListingCreated(editingListing.id);
      } else {
        const listingStatus = intent === 'draft' ? 'draft' : 'pending_approval';
        const id = await createParkingListing({
          listingId: activeListingId,
          ownerId: user.uid,
          ownerName: user.fullName,
          title,
          description,
          propertyType,
          parkingType,
          supportedVehicleTypes: supportedVehicles,
          totalSpaces: Number(totalSpaces),
          pricePerHour: Number(pricePerHour),
          pricePerDay: Number(pricePerDay),
          approxArea: selectedLandmark,
          city,
          exactAddress,
          accessInstructions,
          latitude: Number(latitude),
          longitude: Number(longitude),
          photos: cleanPhotos,
          securityFeatures,
          availableDays,
          timeSlots,
          ownerConfirmedRights,
          listingStatus,
        });

        setSuccessMsg(
          listingStatus === 'draft'
            ? 'Draft saved to your Owner Dashboard. You can continue editing or submit it for approval anytime.'
            : 'Listing submitted with Pending Approval status! It will appear in public Nagpur search results after an authorized Admin approves it.'
        );
        onListingCreated(id);
      }
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : 'Unable to save parking listing. Please try again.',
      ]);
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={isEditMode ? 'Edit SidePark Share Listing' : 'SidePark Share Owner Listing Form'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0B1F33] text-white px-6 py-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-lg">
                {isEditMode ? 'Edit Parking Listing' : 'SidePark Share — List Your Parking'}
              </h2>
              <span className="px-2 py-0.5 rounded bg-[#00A99D]/20 border border-[#00A99D]/40 text-[#E6F7F5] text-[10px] font-semibold">
                {city || 'Nagpur'}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              {isEditMode
                ? 'Update space details, pricing, availability schedule, map pin, or photos.'
                : 'List your residential driveway or commercial parking bay for Nagpur drivers.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SidePark Share form"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {user && !canPublish ? (
          <div className="p-6 space-y-4">
            <div
              className={`p-4 rounded-xl border text-xs space-y-2 ${
                user.ownerStatus === 'pending_verification'
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-[#F5F7FA] border-[#E2E8F0] text-[#172B4D]'
              }`}
            >
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                {user.ownerStatus === 'pending_verification' ? (
                  <>
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Owner Verification Pending</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-[#00A99D] shrink-0" />
                    <span>Parking Owner Verification Required</span>
                  </>
                )}
              </div>
              <p className="leading-relaxed text-[#64748B]">
                {user.ownerStatus === 'pending_verification'
                  ? 'Your Parking Owner application is currently Pending Verification. Pending owners cannot publish publicly bookable listings until an Admin verifies your property details.'
                  : user.ownerStatus === 'rejected'
                  ? 'Your previous Parking Owner application was declined. Review the feedback and resubmit updated property details from Owner Onboarding.'
                  : 'Your account currently holds the Driver role. Apply for Parking Owner verification (property type, capacity, address & authorization) to unlock listing creation.'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOwnerOnboarding();
                }}
                className="h-9 px-4 rounded-lg bg-[#00A99D] hover:bg-[#008F85] text-white text-xs font-semibold cursor-pointer"
              >
                {user.ownerStatus === 'pending_verification'
                  ? 'View Application Status'
                  : 'Apply for Owner Access'}
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitWithIntent(isEditingLiveVerified ? 'save' : 'pending_approval');
            }}
            className="p-6 overflow-y-auto space-y-5 custom-scroll"
          >
            {!user && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Sign in with your verified SidePark AI account to create and manage parking listings.</span>
                </div>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="px-3.5 py-1.5 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Login / Sign Up
                </button>
              </div>
            )}

            {editingListing?.rejectionReason && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-1">
                <p className="font-semibold">
                  {editingListing.suspendedByAdmin ? 'Suspended by Admin' : 'Previous Submission Rejected'}
                </p>
                <p>Reason: {editingListing.rejectionReason}</p>
                <p className="text-rose-700">
                  Update the details below and click <strong>Submit for Approval</strong> to request another review.
                </p>
              </div>
            )}

            {errors.length > 0 && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-1">
                {errors.map((err) => (
                  <p key={err} className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{err}</span>
                  </p>
                ))}
              </div>
            )}

            {successMsg && (
              <div className="p-3.5 rounded-xl bg-[#E6F7F5] border border-[#00A99D]/30 text-[#102A43] text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#00A99D] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{successMsg}</p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="mt-2 px-3 py-1 rounded bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {/* Core Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="share-title" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Parking Space Title *
                </label>
                <input
                  id="share-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Covered Porch Driveway near Mate Square"
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="share-desc" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Description *
                </label>
                <textarea
                  id="share-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe clearance height, gate width, lighting, or convenient turning space..."
                  className="w-full p-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>

              <div>
                <label htmlFor="share-prop-type" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Property Type *
                </label>
                <select
                  id="share-prop-type"
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as 'residential' | 'commercial')}
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                >
                  <option value="residential">Residential</option>
                  <option value="commercial">Commercial</option>
                </select>
              </div>

              <div>
                <label htmlFor="share-cover-type" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Covered or Open Parking *
                </label>
                <select
                  id="share-cover-type"
                  value={parkingType}
                  onChange={(e) => setParkingType(e.target.value as 'covered' | 'open')}
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                >
                  <option value="covered">Covered Parking</option>
                  <option value="open">Open Parking</option>
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#172B4D] mb-1.5">
                  Vehicle Types Supported *
                </span>
                <div className="flex flex-wrap gap-2">
                  {VEHICLE_OPTIONS.map((v) => {
                    const active = supportedVehicles.includes(v.id);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => toggleVehicle(v.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#102A43] text-white border-[#102A43]'
                            : 'bg-white text-[#64748B] border-[#E2E8F0] hover:border-[#102A43]/40'
                        }`}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="share-spaces" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Maximum Vehicle Capacity *
                </label>
                <input
                  id="share-spaces"
                  type="number"
                  min={1}
                  max={500}
                  value={totalSpaces}
                  onChange={(e) => setTotalSpaces(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>

              <div>
                <label htmlFor="share-area" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Locality (Publicly Shown) *
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <select
                    id="share-area"
                    value={selectedLandmark}
                    onChange={(e) => handleLocalityChange(e.target.value)}
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                  >
                    {NAGPUR_LANDMARKS.map((lm) => (
                      <option key={lm.name} value={lm.name}>
                        {lm.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="share-city" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  City *
                </label>
                <input
                  id="share-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Nagpur"
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>
            </div>

            {/* Interactive Map Location Picker */}
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#102A43] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#00A99D]" />
                    Map Location Pin (Click map or drag pin)
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    Pinpoints approximate parking area on Nagpur discovery map.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="share-lat" className="text-[#64748B] font-medium">
                    Lat
                  </label>
                  <input
                    id="share-lat"
                    type="number"
                    step="0.0001"
                    value={latitude}
                    onChange={(e) => setLatitude(Number(e.target.value))}
                    className="w-24 h-8 px-2 rounded border border-[#E2E8F0] bg-white text-xs text-[#172B4D] tabular-nums"
                  />
                  <label htmlFor="share-lng" className="text-[#64748B] font-medium">
                    Lng
                  </label>
                  <input
                    id="share-lng"
                    type="number"
                    step="0.0001"
                    value={longitude}
                    onChange={(e) => setLongitude(Number(e.target.value))}
                    className="w-24 h-8 px-2 rounded border border-[#E2E8F0] bg-white text-xs text-[#172B4D] tabular-nums"
                  />
                </div>
              </div>

              <div
                ref={pickerMapContainerRef}
                data-testid="listing-location-picker-map"
                className="w-full h-48 rounded-lg border border-[#E2E8F0] overflow-hidden bg-[#E8EEF5]"
              />
            </div>

            {/* Parking Space Photos (Firebase Storage + Presets) */}
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#102A43] flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5 text-[#00A99D]" />
                    Parking Space Photos ({photos.length}/6)
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    Upload real bay photos (JPG/PNG/WebP, max 5 MB each) or choose sample presets.
                  </p>
                </div>

                <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingPhoto}
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              {photoError && (
                <p className="text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{photoError}</span>
                </p>
              )}

              {photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {photos.map((url, idx) => (
                    <div
                      key={`${url}_${idx}`}
                      className="relative group rounded-lg overflow-hidden border border-[#E2E8F0] bg-white h-24"
                    >
                      <img
                        src={url}
                        alt={`Parking bay photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-1.5 flex items-center justify-between gap-1">
                        {idx === 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-white">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            Cover
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetCoverPhoto(idx)}
                            className="text-[10px] font-semibold text-white/90 hover:text-white underline cursor-pointer"
                          >
                            Set cover
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove photo ${idx + 1}`}
                          onClick={() => void handleRemovePhoto(idx)}
                          className="p-1 rounded bg-white/90 text-rose-600 hover:bg-white cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#64748B]">Add sample photo:</span>
                {PRESET_IMAGES.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => handleAddPresetPhoto(preset.url)}
                    className={`px-2 py-1 rounded border cursor-pointer ${
                      photos.includes(preset.url)
                        ? 'bg-[#E6F7F5] border-[#00A99D] text-[#102A43] font-semibold'
                        : 'bg-white border-[#E2E8F0] text-[#64748B] hover:border-[#102A43]/40'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Security Features */}
            <div>
              <span className="block text-xs font-semibold text-[#172B4D] mb-1.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00A99D]" />
                Security Features
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SECURITY_OPTIONS.map((feat) => {
                  const active = securityFeatures.includes(feat);
                  return (
                    <button
                      key={feat}
                      type="button"
                      onClick={() => toggleSecurityFeature(feat)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                        active
                          ? 'bg-[#E6F7F5] text-[#102A43] border-[#00A99D]'
                          : 'bg-white text-[#64748B] border-[#E2E8F0] hover:border-[#102A43]/40'
                      }`}
                    >
                      {feat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Private Access Details */}
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
                  <Lock className="w-3.5 h-3.5 text-[#102A43]" />
                  <span>Full Address &amp; Entry/Exit Instructions (Confidential until booking confirmed)</span>
                </div>
                {loadingPrivateAccess && (
                  <span className="text-[11px] text-[#64748B]">Loading saved address...</span>
                )}
              </div>
              <div>
                <label htmlFor="share-exact-addr" className="block text-xs font-medium text-[#64748B] mb-1">
                  Full Exact Street / Plot Address *
                </label>
                <input
                  id="share-exact-addr"
                  type="text"
                  value={exactAddress}
                  onChange={(e) => setExactAddress(e.target.value)}
                  placeholder="e.g. Plot 24, Lane 2, near Mate Square, Laxmi Nagar, Nagpur 440022"
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>
              <div>
                <label htmlFor="share-instructions" className="block text-xs font-medium text-[#64748B] mb-1">
                  Entry &amp; Exit Instructions
                </label>
                <textarea
                  id="share-instructions"
                  rows={2}
                  value={accessInstructions}
                  onChange={(e) => setAccessInstructions(e.target.value)}
                  placeholder="e.g. Enter via silver main gate, park inside left covered bay, exit via lane 2."
                  className="w-full p-2.5 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>
            </div>

            {/* Pricing & Schedule */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="share-hour-price" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Hourly Price (₹ INR) *
                </label>
                <input
                  id="share-hour-price"
                  type="number"
                  min={5}
                  max={10000}
                  value={pricePerHour}
                  onChange={(e) => setPricePerHour(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>

              <div>
                <label htmlFor="share-day-price" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Daily Cap Price (₹ INR) *
                </label>
                <input
                  id="share-day-price"
                  type="number"
                  min={5}
                  max={50000}
                  value={pricePerDay}
                  onChange={(e) => setPricePerDay(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#172B4D] mb-1.5">
                  Available Days *
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((day) => {
                    const active = availableDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                          active
                            ? 'bg-[#102A43] text-white border-[#102A43]'
                            : 'bg-white text-[#64748B] border-[#E2E8F0] hover:border-[#102A43]/40'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="share-slots" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Available Time Slots *
                </label>
                <input
                  id="share-slots"
                  type="text"
                  value={timeSlots}
                  onChange={(e) => setTimeSlots(e.target.value)}
                  placeholder="e.g. 9 AM – 6 PM or 24 Hours"
                  className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-xs text-[#172B4D] cursor-pointer">
              <input
                type="checkbox"
                checked={ownerConfirmedRights}
                onChange={(e) => setOwnerConfirmedRights(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-[#E2E8F0] accent-[#00A99D]"
              />
              <span>
                I confirm that I own or have explicit legal authorization to rent out this parking space, and understand new listings remain in{' '}
                <strong>Pending Approval</strong> status until approved by an authorized Admin.
              </span>
            </label>

            <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-lg border border-[#E2E8F0] text-sm font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
              >
                Cancel
              </button>

              {!isEditingLiveVerified && (
                <button
                  type="button"
                  disabled={submittingAction !== null || uploadingPhoto}
                  onClick={() => void submitWithIntent('draft')}
                  className="h-10 px-4 rounded-lg border border-[#102A43] text-[#102A43] hover:bg-[#F5F7FA] disabled:opacity-60 text-sm font-semibold cursor-pointer"
                >
                  {submittingAction === 'draft' ? 'Saving Draft...' : 'Save as Draft'}
                </button>
              )}

              <button
                type="submit"
                disabled={submittingAction !== null || uploadingPhoto}
                className="h-10 px-5 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {submittingAction === 'save'
                  ? 'Saving Changes...'
                  : submittingAction === 'pending_approval'
                  ? 'Submitting...'
                  : isEditingLiveVerified
                  ? 'Save Changes'
                  : 'Submit for Approval'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
