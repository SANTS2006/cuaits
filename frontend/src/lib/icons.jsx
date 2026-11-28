/** The app's icons, drawn with Lucide. They size with the surrounding text unless `size` is given. */
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bell, BookOpen, Building2, CalendarDays, Camera, Check, ChevronLeft,
  ChevronRight, CircleAlert, CircleCheck, CircleX, ClipboardList, Clock, Copy, Download, Ellipsis, Eye, EyeOff,
  FileUp, FolderOpen, Globe, GraduationCap, HandCoins, Heart, HeartHandshake, History, House, IdCard, Inbox, Info,
  Key, Landmark, LayoutGrid, Lightbulb, LoaderCircle, Lock, LogIn, LogOut, Mail, MapPin, Megaphone, Menu,
  MessageCircle, Minus, Moon, Package, Phone, Plus, Printer, RefreshCw, Reply, Save, Search, Send,
  Settings, Shield, ShoppingBag, Sun, Target, Trash2, TriangleAlert, User, UserCog, UserPlus, UserRound, Users,
  Vote, X, PencilLine,
} from "lucide-react";

const icon = (Shape) => function Icon({ size = "1em", ...rest }) {
  return <Shape size={size} aria-hidden="true" {...rest} />;
};

export const FaAngleRight = icon(ChevronRight);
export const FaArrowDown = icon(ArrowDown);
export const FaArrowLeft = icon(ArrowLeft);
export const FaArrowRight = icon(ArrowRight);
export const FaArrowUp = icon(ArrowUp);
export const FaBars = icon(Menu);
export const FaBell = icon(Bell);
export const FaBookOpen = icon(BookOpen);
export const FaBox = icon(Package);
export const FaBuilding = icon(Building2);
export const FaBullhorn = icon(Megaphone);
export const FaBullseye = icon(Target);
export const FaCalendarAlt = icon(CalendarDays);
export const FaCamera = icon(Camera);
export const FaCheck = icon(Check);
export const FaCheckCircle = icon(CircleCheck);
export const FaChevronLeft = icon(ChevronLeft);
export const FaChevronRight = icon(ChevronRight);
export const FaClock = icon(Clock);
export const FaCog = icon(Settings);
export const FaCopy = icon(Copy);
export const FaDownload = icon(Download);
export const FaEdit = icon(PencilLine);
export const FaEllipsisH = icon(Ellipsis);
export const FaEnvelope = icon(Mail);
export const FaExclamationCircle = icon(CircleAlert);
export const FaExclamationTriangle = icon(TriangleAlert);
export const FaEye = icon(Eye);
export const FaEyeSlash = icon(EyeOff);
export const FaFileUpload = icon(FileUp);
export const FaFolderOpen = icon(FolderOpen);
export const FaGlobe = icon(Globe);
export const FaGraduationCap = icon(GraduationCap);
export const FaHandHoldingUsd = icon(HandCoins);
export const FaHandsHelping = icon(HeartHandshake);
export const FaHeart = icon(Heart);
export const FaHistory = icon(History);
export const FaHome = icon(House);
export const FaIdCard = icon(IdCard);
export const FaInbox = icon(Inbox);
export const FaInfoCircle = icon(Info);
export const FaKey = icon(Key);
export const FaLightbulb = icon(Lightbulb);
export const FaLock = icon(Lock);
export const FaMapMarkerAlt = icon(MapPin);
export const FaMinus = icon(Minus);
export const FaMoon = icon(Moon);
export const FaPaperPlane = icon(Send);
export const FaPhone = icon(Phone);
export const FaPhoneAlt = icon(Phone);
export const FaPlus = icon(Plus);
export const FaPrint = icon(Printer);
export const FaRegCommentDots = icon(MessageCircle);
export const FaRegEnvelope = icon(Mail);
export const FaReply = icon(Reply);
export const FaSave = icon(Save);
export const FaSearch = icon(Search);
export const FaShieldAlt = icon(Shield);
export const FaShoppingBag = icon(ShoppingBag);
export const FaSignInAlt = icon(LogIn);
export const FaSignOutAlt = icon(LogOut);
export const FaSpinner = icon(LoaderCircle);
export const FaSun = icon(Sun);
export const FaSyncAlt = icon(RefreshCw);
export const FaThLarge = icon(LayoutGrid);
export const FaTimes = icon(X);
export const FaTimesCircle = icon(CircleX);
export const FaTrash = icon(Trash2);
export const FaUniversity = icon(Landmark);
export const FaUser = icon(User);
export const FaUserCog = icon(UserCog);
export const FaUserFriends = icon(Users);
export const FaUserPlus = icon(UserPlus);
export const FaUserTie = icon(UserRound);
export const FaUsers = icon(Users);
export const FaVoteYea = icon(Vote);
export const FaWpforms = icon(ClipboardList);
