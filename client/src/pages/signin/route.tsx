import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { useAuth } from '~/context/AuthContext';
import { Login } from './Login';
import Signup from './Signup';

/** Sign in / Sign up: the same screen as Vedaz's email sign-in (the phone OTP and Google options are left out) */
const SigninWithEmail = ({ initialTab = 'signin' }: { initialTab?: 'signin' | 'signup' }) => {
	const { user } = useAuth();
	const navigate = useNavigate();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		if (mounted && user) {
			navigate('/chats', { replace: true });
		}
	}, [mounted, user, navigate]);

	const showForm = !mounted || !user;

	return (
		<div className='flex h-[100dvh] w-full justify-center'>
			<div className='mx-auto my-auto flex h-fit w-full max-w-lg flex-col rounded-xl border p-4 px-8'>
				{showForm ? (
					<Tabs defaultValue={initialTab} className='w-full'>
						<h1 className='mb-4 mt-2 text-center text-2xl font-bold text-[#641368]'>Vedaz Chat</h1>
						<TabsList className='mb-6 w-full bg-customPurple/5'>
							<TabsTrigger value='signin' className='w-full'>
								Signin
							</TabsTrigger>
							<TabsTrigger value='signup' className='w-full'>
								Signup
							</TabsTrigger>
						</TabsList>
						<TabsContent value='signin'>
							<Login />
						</TabsContent>
						<TabsContent value='signup'>
							<Signup />
						</TabsContent>
					</Tabs>
				) : null}
			</div>
		</div>
	);
};

export default SigninWithEmail;
